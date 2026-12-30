import json
from datetime import datetime, timezone
from sqlalchemy import desc, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..models import AppSettingORM, AuditLogORM, SystemErrorORM
from ..schemas import AuditLogEntrySchema, SystemErrorEntrySchema

_SENSITIVE_FRAGMENTS = ("password", "secret", "token", "hash", "authorization")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def sanitize_detail(text: str) -> str:
    cleaned = text.strip()
    lower = cleaned.lower()
    for frag in _SENSITIVE_FRAGMENTS:
        if f"{frag}=" in lower or f'"{frag}"' in lower:
            return "[redacted sensitive details]"
    return cleaned[:400]


def record_audit(
    db: Session,
    *,
    actor_username: str,
    actor_role: str,
    action: str,
    target_type: str,
    target_id: str | None = None,
    result: str = "SUCCESS",
    detail: str = "",
) -> None:
    """Persist an audit log record without storing passwords or tokens."""
    try:
        row = AuditLogORM(
            timestamp_iso=_now_iso(),
            actor_username=actor_username[:64],
            actor_role=actor_role[:24],
            action=action[:48],
            target_type=target_type[:48],
            target_id=target_id[:80] if target_id else None,
            result=result[:24],
            detail=sanitize_detail(detail),
        )
        db.add(row)
        db.commit()
    except SQLAlchemyError:
        db.rollback()


def list_audit_logs(
    db: Session,
    *,
    limit: int = 100,
    action: str | None = None,
    result: str | None = None,
) -> list[AuditLogEntrySchema]:
    stmt = select(AuditLogORM).order_by(desc(AuditLogORM.id))
    if action and action != "all":
        stmt = stmt.where(AuditLogORM.action == action)
    if result and result != "all":
        stmt = stmt.where(AuditLogORM.result == result)
    rows = db.scalars(stmt.limit(limit)).all()
    return [
        AuditLogEntrySchema(
            id=r.id,
            timestampIso=r.timestamp_iso,
            actorUsername=r.actor_username,
            actorRole=r.actor_role,
            action=r.action,
            targetType=r.target_type,
            targetId=r.target_id,
            result=r.result,
            detail=r.detail,
        )
        for r in rows
    ]


def record_system_error(db: Session, source: str, message: str, severity: str = "error") -> None:
    try:
        row = SystemErrorORM(
            timestamp_iso=_now_iso(),
            source=source[:64],
            severity=severity[:16],
            message=sanitize_detail(message),
        )
        db.add(row)
        db.commit()
    except SQLAlchemyError:
        db.rollback()


def list_recent_errors(db: Session, limit: int = 15) -> list[SystemErrorEntrySchema]:
    rows = db.scalars(select(SystemErrorORM).order_by(desc(SystemErrorORM.id)).limit(limit)).all()
    return [
        SystemErrorEntrySchema(
            id=r.id,
            timestampIso=r.timestamp_iso,
            source=r.source,
            severity=r.severity,
            message=r.message,
        )
        for r in rows
    ]


def record_backup_status(db: Session, *, backup_type: str, verified: bool, detail: str) -> None:
    now = _now_iso()
    payload = {
        "lastSuccessfulBackupIso": now,
        "lastBackupType": backup_type,
        "lastBackupVerified": verified,
        "detail": detail[:200],
    }
    row = db.get(AppSettingORM, "system.last_backup")
    if row is None:
        db.add(
            AppSettingORM(
                key="system.last_backup",
                value_json=json.dumps(payload),
                updated_at=now,
            )
        )
    else:
        row.value_json = json.dumps(payload)
        row.updated_at = now
    db.commit()


def get_last_backup_status(db: Session) -> dict[str, object]:
    row = db.get(AppSettingORM, "system.last_backup")
    if row is None:
        return {
            "lastSuccessfulBackupIso": None,
            "lastBackupType": None,
            "lastBackupVerified": False,
        }
    try:
        return json.loads(row.value_json)
    except json.JSONDecodeError:
        return {
            "lastSuccessfulBackupIso": None,
            "lastBackupType": None,
            "lastBackupVerified": False,
        }
