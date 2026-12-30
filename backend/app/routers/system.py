import os
import secrets
import shutil
import sqlite3
import tempfile
from collections.abc import Iterator
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import BenchmarkRunORM, ExperimentORM, ReportSnapshotORM, UserAccountORM
from ..schemas import (
    AuditLogEntrySchema,
    BackupBundleSchema,
    BackupRestoreRequestSchema,
    SystemHealthDetailsSchema,
    UserOutSchema,
    WorkspacePreferencesSchema,
)
from ..services import audit_service, auth_service, storage_service

router = APIRouter(tags=["System & Backup"])


def _resolve_active_db_file(db: Session) -> Path:
    try:
        bind = db.get_bind()
        db_url = getattr(bind, "url", None)
        database_path = getattr(db_url, "database", None)
        if database_path and database_path != ":memory:":
            return Path(database_path)
    except Exception:
        pass
    return settings.resolved_db_file


def _verify_sqlite_file(file_path: Path) -> bool:
    conn = sqlite3.connect(str(file_path))
    try:
        row = conn.execute("PRAGMA integrity_check").fetchone()
        return bool(row and str(row[0]).lower() == "ok")
    finally:
        conn.close()


def _resolve_dialect_name(db: Session) -> str:
    try:
        bind = db.get_bind()
        return str(bind.dialect.name).lower()
    except Exception:
        return "sqlite"


def _resolve_safe_db_label(db: Session) -> str:
    dialect = _resolve_dialect_name(db)
    if dialect != "sqlite":
        try:
            bind = db.get_bind()
            db_url = getattr(bind, "url", None)
            db_name = getattr(db_url, "database", None) or "postgres"
            return f"{dialect}:{str(db_name).split('/')[-1]}"
        except Exception:
            return dialect
    return str(_resolve_active_db_file(db).name)


@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except SQLAlchemyError:
        db_ok = False
    dialect = _resolve_dialect_name(db)
    return {
        "status": "ok" if db_ok else "degraded",
        "dbOk": db_ok,
        "version": settings.app_version,
        "dataSource": "synthetic_only",
        "dbEngine": dialect,
        "dbPath": _resolve_safe_db_label(db),
    }


@router.get("/system/health", response_model=SystemHealthDetailsSchema)
def system_health_details(
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    dialect = _resolve_dialect_name(db)
    db_ok = False
    db_integrity_ok = False
    db_size = 0
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
        if dialect == "sqlite":
            row = db.execute(text("PRAGMA quick_check")).fetchone()
            db_integrity_ok = bool(row and str(row[0]).lower() == "ok")
            db_file = _resolve_active_db_file(db)
            db_size = db_file.stat().st_size if db_file.exists() else 0
        else:
            db_integrity_ok = True
            try:
                size_row = db.execute(text("SELECT pg_database_size(current_database())")).fetchone()
                db_size = int(size_row[0]) if size_row and size_row[0] is not None else 0
            except SQLAlchemyError:
                db_size = 0
    except SQLAlchemyError as exc:
        audit_service.record_system_error(db, "system.health", f"Database connectivity check failed: {exc}")

    exp_count = int(db.scalar(select(func.count()).select_from(ExperimentORM)) or 0)
    rpt_count = int(db.scalar(select(func.count()).select_from(ReportSnapshotORM)) or 0)
    bm_count = int(db.scalar(select(func.count()).select_from(BenchmarkRunORM)) or 0)
    user_count = int(db.scalar(select(func.count()).select_from(UserAccountORM)) or 0)
    backup_meta = audit_service.get_last_backup_status(db)
    recent_errors = audit_service.list_recent_errors(db, limit=15)

    return SystemHealthDetailsSchema(
        backendAvailable=True,
        dbOk=db_ok,
        dbIntegrityOk=db_integrity_ok,
        appVersion=settings.app_version,
        dataSource="synthetic_only",
        dbPath=_resolve_safe_db_label(db),
        dbSizeBytes=db_size,
        experimentCount=exp_count,
        reportCount=rpt_count,
        benchmarkCount=bm_count,
        userCount=user_count,
        lastSuccessfulBackupIso=(
            str(backup_meta["lastSuccessfulBackupIso"])
            if backup_meta.get("lastSuccessfulBackupIso")
            else None
        ),
        lastBackupType=(
            str(backup_meta["lastBackupType"]) if backup_meta.get("lastBackupType") else None
        ),
        lastBackupVerified=bool(backup_meta.get("lastBackupVerified", False)),
        offlineReadyArchitecture=(dialect == "sqlite"),
        dbEngine=dialect,
        recentErrors=recent_errors,
    )


@router.get("/audit", response_model=list[AuditLogEntrySchema])
def list_audit_endpoint(
    limit: int = Query(default=100, ge=1, le=250),
    action: str | None = Query(default=None, max_length=48),
    result: str | None = Query(default=None, max_length=24),
    _operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    return audit_service.list_audit_logs(db, limit=limit, action=action, result=result)


@router.get("/settings", response_model=WorkspacePreferencesSchema)
def get_settings_endpoint(
    _user: UserOutSchema = Depends(auth_service.require_authenticated),
    db: Session = Depends(get_db),
):
    try:
        return storage_service.get_preferences(db)
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=500, detail="Failed to load settings") from exc


@router.put("/settings", response_model=WorkspacePreferencesSchema)
def save_settings_endpoint(
    prefs: WorkspacePreferencesSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        saved = storage_service.save_preferences(db, prefs)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="SETTINGS_UPDATE",
            target_type="workspace_preferences",
            result="SUCCESS",
            detail=f"Updated workspace preferences (grid={prefs.showGrid}, reducedMotion={prefs.reducedMotion})",
        )
        return saved
    except SQLAlchemyError as exc:
        db.rollback()
        audit_service.record_system_error(db, "settings.save", f"Settings update failed: {exc}")
        raise HTTPException(status_code=500, detail="Failed to save settings") from exc


@router.get("/backup/export", response_model=BackupBundleSchema)
def export_backup_endpoint(
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        bundle = storage_service.export_backup_bundle(db)
        audit_service.record_backup_status(
            db,
            backup_type="json",
            verified=True,
            detail=f"Exported {len(bundle.experiments)} experiments and {len(bundle.benchmarks)} benchmarks",
        )
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="BACKUP_JSON_EXPORT",
            target_type="backup_bundle",
            result="SUCCESS",
            detail=f"Exported verified JSON backup ({len(bundle.experiments)} runs)",
        )
        return bundle
    except SQLAlchemyError as exc:
        audit_service.record_system_error(db, "backup.export", f"JSON backup export failed: {exc}")
        raise HTTPException(status_code=500, detail="Failed to build backup bundle") from exc


@router.post("/backup/restore")
def restore_backup_endpoint(
    req: BackupRestoreRequestSchema,
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    try:
        res = storage_service.restore_backup_bundle(db, req)
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="BACKUP_RESTORE",
            target_type="backup_bundle",
            result="SUCCESS",
            detail=(
                f"Restored {res['importedExperiments']} experiment(s) and "
                f"{res['importedBenchmarks']} benchmark(s) (mode={req.conflictMode})"
            ),
        )
        return res
    except storage_service.ConflictError as exc:
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="BACKUP_RESTORE",
            target_type="backup_bundle",
            result="ERROR",
            detail=str(exc),
        )
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SQLAlchemyError as exc:
        db.rollback()
        audit_service.record_system_error(db, "backup.restore", f"Backup restore failed: {exc}")
        raise HTTPException(status_code=500, detail="Backup restore failed") from exc


def _create_private_backup_dir() -> Path:
    """Create a dedicated private temporary directory for a single SQLite backup."""
    tmp_dir = Path(tempfile.mkdtemp(prefix="optialign-backup-"))
    try:
        os.chmod(tmp_dir, 0o700)
    except OSError:
        pass
    return tmp_dir


def _cleanup_backup_dir(tmp_dir: Path) -> None:
    shutil.rmtree(tmp_dir, ignore_errors=True)


def _stream_backup_file(snapshot_path: Path, tmp_dir: Path, chunk_size: int = 65536) -> Iterator[bytes]:
    """Stream snapshot bytes and guarantee temp directory cleanup on EOF, error, or cancellation."""
    try:
        with open(snapshot_path, "rb") as handle:
            while True:
                chunk = handle.read(chunk_size)
                if not chunk:
                    break
                yield chunk
    finally:
        _cleanup_backup_dir(tmp_dir)


@router.get("/backup/sqlite")
def download_sqlite_backup(
    operator: UserOutSchema = Depends(auth_service.require_operator),
    db: Session = Depends(get_db),
):
    if _resolve_dialect_name(db) != "sqlite":
        raise HTTPException(
            status_code=400,
            detail="Binary SQLite backup is only available in local SQLite mode; use verified JSON backup (/api/v1/backup/export) when using PostgreSQL.",
        )
    db_file = _resolve_active_db_file(db)
    if not db_file.exists():
        raise HTTPException(status_code=404, detail="SQLite database file not yet initialized")

    tmp_dir = _create_private_backup_dir()
    snapshot_path = tmp_dir / f"{secrets.token_hex(12)}.db"
    try:
        # Use SQLite online backup API so WAL/active connections produce a consistent snapshot
        src_conn = sqlite3.connect(str(db_file))
        dst_conn = sqlite3.connect(str(snapshot_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

        try:
            os.chmod(snapshot_path, 0o600)
        except OSError:
            pass

        verified = _verify_sqlite_file(snapshot_path)
        if not verified:
            audit_service.record_system_error(
                db, "backup.sqlite", "SQLite snapshot failed PRAGMA integrity_check"
            )
            raise HTTPException(status_code=500, detail="Backup snapshot failed SQLite integrity verification")

        size_bytes = snapshot_path.stat().st_size
        audit_service.record_backup_status(
            db,
            backup_type="sqlite",
            verified=True,
            detail=f"Verified SQLite snapshot ({size_bytes} bytes)",
        )
        audit_service.record_audit(
            db,
            actor_username=operator.username,
            actor_role=operator.role,
            action="BACKUP_SQLITE",
            target_type="sqlite_db",
            target_id=db_file.name,
            result="SUCCESS",
            detail="Created and verified SQLite backup via PRAGMA integrity_check",
        )
    except Exception:
        _cleanup_backup_dir(tmp_dir)
        raise

    return StreamingResponse(
        _stream_backup_file(snapshot_path, tmp_dir),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": 'attachment; filename="optialign-backup.db"',
            "X-Backup-Verified": "true",
        },
    )
