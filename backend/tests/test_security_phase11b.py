import sys
import tempfile
from pathlib import Path

from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.routers import system as system_router
from app.services import auth_service
from tests.test_api import make_sample_experiment, make_test_client


def test_private_sqlite_backup_cleanup_on_success_failure_and_cancellation(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "phase11b_backup.db"
    client, engine = make_test_client(db_file, auto_auth=True)
    client.post("/api/v1/experiments", json=make_sample_experiment("EXP-BK-01", "Backup Run"))

    created_dirs: list[Path] = []
    real_mkdtemp = tempfile.mkdtemp

    def tracked_mkdtemp(prefix: str = "tmp"):
        d = Path(real_mkdtemp(prefix=prefix, dir=str(tmp_path)))
        created_dirs.append(d)
        return str(d)

    monkeypatch.setattr(system_router.tempfile, "mkdtemp", tracked_mkdtemp)

    # 1. Normal download succeeds, does NOT leave predictable filename in tempdir, and cleans up after stream
    resp = client.get("/api/v1/backup/sqlite")
    assert resp.status_code == 200
    assert resp.content.startswith(b"SQLite format 3")
    assert len(created_dirs) == 1
    assert not created_dirs[0].exists()
    assert not (Path(tempfile.gettempdir()) / f"optialign-backup-{db_file.stem}.db").exists()

    # 2. Failed PRAGMA integrity_check cleans up temp directory before raising 500
    monkeypatch.setattr(system_router, "_verify_sqlite_file", lambda _p: False)
    fail_resp = client.get("/api/v1/backup/sqlite")
    assert fail_resp.status_code == 500
    assert len(created_dirs) == 2
    assert not created_dirs[1].exists()
    monkeypatch.undo()
    monkeypatch.setattr(system_router.tempfile, "mkdtemp", tracked_mkdtemp)

    # 3. Pre-response audit exception cleans up temp directory
    def explode_audit(*_args, **_kwargs):
        raise RuntimeError("Simulated audit write error")

    monkeypatch.setattr(system_router.audit_service, "record_backup_status", explode_audit)
    try:
        client.get("/api/v1/backup/sqlite")
        assert False, "Expected exception when audit recording fails"
    except RuntimeError:
        pass
    assert len(created_dirs) == 3
    assert not created_dirs[2].exists()

    # 4. Mid-stream client cancellation / generator close cleans up immediately
    cancel_dir = Path(real_mkdtemp(prefix="optialign-cancel-", dir=str(tmp_path)))
    cancel_file = cancel_dir / "secret_snapshot.db"
    cancel_file.write_bytes(b"SQLite format 3" + b"X" * 131072)

    gen = system_router._stream_backup_file(cancel_file, cancel_dir, chunk_size=1024)
    first_chunk = next(gen)
    assert len(first_chunk) == 1024
    assert cancel_dir.exists()
    gen.close()  # Simulate ASGI client disconnect mid-stream
    assert not cancel_dir.exists()

    client.close()
    engine.dispose()


def test_bounded_login_throttling_with_recovery_and_memory_cap(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "phase11b_throttle.db"
    client, engine = make_test_client(db_file, auto_auth=False)

    now = [1000.0]
    auth_service.login_throttle.reset()
    auth_service.login_throttle.set_clock(lambda: now[0])

    try:
        setup = client.post(
            "/api/v1/auth/setup",
            json={
                "username": "op.throttle",
                "displayName": "Throttle Operator",
                "password": "StrongPassword!11",
            },
        )
        assert setup.status_code == 201

        # 5 consecutive failures return 401
        for i in range(5):
            r = client.post(
                "/api/v1/auth/login",
                json={"username": "op.throttle", "password": f"WrongPass-{i}"},
            )
            assert r.status_code == 401

        # 6th attempt is throttled with 429 + Retry-After BEFORE password verification
        verify_calls = [0]
        real_verify = auth_service.verify_password

        def spy_verify(pw: str, h: str) -> bool:
            verify_calls[0] += 1
            return real_verify(pw, h)

        monkeypatch.setattr(auth_service, "verify_password", spy_verify)

        blocked = client.post(
            "/api/v1/auth/login",
            json={"username": "op.throttle", "password": "StrongPassword!11"},
        )
        assert blocked.status_code == 429
        assert int(blocked.headers["Retry-After"]) == 30
        assert verify_calls[0] == 0

        # Advance fake clock 10s -> still throttled with smaller Retry-After
        now[0] += 10.0
        still_blocked = client.post(
            "/api/v1/auth/login",
            json={"username": "op.throttle", "password": "StrongPassword!11"},
        )
        assert still_blocked.status_code == 429
        assert int(still_blocked.headers["Retry-After"]) == 20

        # Advance past 30s cooldown -> automatic recovery allows valid login & clears throttle
        now[0] += 21.0
        recovered = client.post(
            "/api/v1/auth/login",
            json={"username": "op.throttle", "password": "StrongPassword!11"},
        )
        assert recovered.status_code == 200
        assert verify_calls[0] == 1

        # Verify bounded escalation never exceeds max_cooldown_seconds (120s)
        for level in range(6):
            for _ in range(5):
                auth_service.login_throttle.record_failure(username="op.escalate", client_key="c1")
            wait_sec = auth_service.login_throttle.check_blocked(username="op.escalate", client_key="c1")
            assert wait_sec is not None and wait_sec <= 120
            now[0] += 125.0
            assert auth_service.login_throttle.check_blocked(username="op.escalate", client_key="c1") is None

        # Verify memory remains strictly bounded under username spray attack
        for idx in range(350):
            auth_service.login_throttle.record_failure(username=f"spray_{idx}", client_key=f"ip_{idx % 200}")
        user_count, client_count = auth_service.login_throttle.snapshot_counts()
        assert user_count <= auth_service.login_throttle.max_user_entries
        assert client_count <= auth_service.login_throttle.max_client_entries

        # Audit log recorded throttling without leaking any password string
        SessionLocal = sessionmaker(bind=engine)
        with SessionLocal() as db:
            from sqlalchemy import select
            from app.models import AuditLogORM

            throttled_logs = db.scalars(
                select(AuditLogORM).where(AuditLogORM.action == "AUTH_THROTTLED")
            ).all()
            assert len(throttled_logs) >= 2
            assert "WrongPass" not in str([l.detail for l in throttled_logs])
            assert "StrongPassword" not in str([l.detail for l in throttled_logs])
    finally:
        monkeypatch.undo()
        auth_service.login_throttle.set_clock(None)
        auth_service.login_throttle.reset()
        client.close()
        engine.dispose()
