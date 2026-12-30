"""Secure local CLI password reset utility for OptiAlign Operator recovery.

Features:
- Accepts no plaintext password CLI arguments (private interactive getpass prompt only).
- Automatically creates a verified online SQLite backup before modifying user_accounts.
- Reuses Argon2 hashing from app.services.auth_service.
- Revokes all active sessions for the operator and records a sanitized audit entry.
- Preserves all experiments, observations, benchmarks, settings, and report snapshots.
"""

from __future__ import annotations

import argparse
import getpass
import sqlite3
import sys
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import settings
from app.database import create_sqlite_engine, init_db
from app.models import ExperimentORM, ReportSnapshotORM, SessionTokenORM, UserAccountORM
from app.services.audit_service import record_audit
from app.services.auth_service import hash_password, normalize_username


def create_verified_sqlite_backup(db_file: Path) -> Path:
    if not db_file.exists():
        raise FileNotFoundError(f"SQLite database not found: {db_file}")

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%SZ")
    backup_file = db_file.with_name(f"{db_file.stem}.pre-reset-{stamp}{db_file.suffix}")
    counter = 1
    while backup_file.exists():
        backup_file = db_file.with_name(
            f"{db_file.stem}.pre-reset-{stamp}-{counter}{db_file.suffix}"
        )
        counter += 1

    src = sqlite3.connect(str(db_file))
    dst = sqlite3.connect(str(backup_file))
    try:
        with dst:
            src.backup(dst)
        check = dst.execute("PRAGMA integrity_check").fetchone()
        if not check or check[0] != "ok":
            raise RuntimeError(f"Backup integrity check failed: {check}")
    finally:
        dst.close()
        src.close()

    return backup_file


def list_operator_accounts(db: Session) -> list[UserAccountORM]:
    return list(
        db.scalars(
            select(UserAccountORM)
            .where(UserAccountORM.role == "operator")
            .order_by(UserAccountORM.username.asc())
        ).all()
    )


def reset_operator_password_from_prompt(
    *,
    db_file: Path,
    username: str | None = None,
    secret_reader: Callable[[str], str] = getpass.getpass,
) -> dict[str, str | int]:
    """Backs up db_file, reads new password privately, updates Argon2 hash, revokes sessions."""
    backup_file = create_verified_sqlite_backup(db_file)
    engine = create_sqlite_engine(f"sqlite:///{db_file.as_posix()}")
    init_db(engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    try:
        with SessionLocal() as db:
            operators = list_operator_accounts(db)
            if not operators:
                raise RuntimeError("No Operator account exists in this database; use First-Run Setup.")

            if username:
                norm = normalize_username(username)
                target = next((u for u in operators if u.username == norm), None)
                if target is None:
                    available = ", ".join(u.username for u in operators)
                    raise ValueError(
                        f"Operator '{norm}' not found. Available Operator account(s): {available}"
                    )
            elif len(operators) == 1:
                target = operators[0]
            else:
                available = ", ".join(u.username for u in operators)
                raise ValueError(
                    f"Multiple Operator accounts found ({available}); re-run with --username <name>."
                )

            print(f"OptiAlign Local Recovery — Operator account: {target.username} ({target.display_name})")
            print(f"Verified backup created: {backup_file}")
            print("Password input is hidden and will not be logged or displayed.")

            pw1 = secret_reader("Enter new password (min 8 characters): ")
            if len(pw1) < 8:
                raise ValueError("Password must be at least 8 characters long.")
            pw2 = secret_reader("Confirm new password: ")
            if pw1 != pw2:
                raise ValueError("Passwords did not match. No changes were saved.")

            target.password_hash = hash_password(pw1)
            target.is_active = True
            del pw1, pw2

            active_sessions = list(
                db.scalars(
                    select(SessionTokenORM).where(
                        SessionTokenORM.user_id == target.id,
                        SessionTokenORM.revoked.is_(False),
                    )
                ).all()
            )
            for sess in active_sessions:
                sess.revoked = True

            record_audit(
                db,
                actor_username=target.username,
                actor_role=target.role,
                action="OPERATOR_PASSWORD_RESET_CLI",
                target_type="user_account",
                target_id=target.id,
                result="SUCCESS",
                detail=f"Local Operator password reset; revoked {len(active_sessions)} active session(s).",
            )

            exp_count = int(db.scalar(select(func.count()).select_from(ExperimentORM)) or 0)
            rpt_count = int(db.scalar(select(func.count()).select_from(ReportSnapshotORM)) or 0)

            return {
                "username": target.username,
                "backupPath": str(backup_file),
                "revokedSessions": len(active_sessions),
                "preservedExperiments": exp_count,
                "preservedReports": rpt_count,
            }
    finally:
        engine.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Reset local OptiAlign Operator password privately with automatic SQLite backup."
    )
    parser.add_argument(
        "--db",
        type=Path,
        default=settings.resolved_db_file,
        help="Path to OptiAlign SQLite database (defaults to configured backend optialign.db).",
    )
    parser.add_argument(
        "--username",
        type=str,
        default=None,
        help="Operator username to reset (optional when a single Operator account exists).",
    )
    args = parser.parse_args(argv)

    try:
        summary = reset_operator_password_from_prompt(
            db_file=args.db.resolve(),
            username=args.username,
        )
    except KeyboardInterrupt:
        print("\nPassword reset cancelled. No changes were made.")
        return 130
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    print(
        f"Success: Password updated for Operator '{summary['username']}'. "
        f"Revoked {summary['revokedSessions']} prior session(s). "
        f"Preserved {summary['preservedExperiments']} experiment(s) and "
        f"{summary['preservedReports']} report snapshot(s)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
