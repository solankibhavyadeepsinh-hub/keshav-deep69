import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.models import AuditLogORM, SessionTokenORM, UserAccountORM
from tests.test_api import make_sample_experiment, make_test_client


def test_first_run_setup_hashing_session_expiry_and_logout(tmp_path: Path):
    db_file = tmp_path / "auth_phase7.db"
    client, engine = make_test_client(db_file, auto_auth=False)

    # Uninitialized status
    st = client.get("/api/v1/auth/status")
    assert st.status_code == 200
    assert st.json()["initialized"] is False

    # Protected routes reject unauthenticated access
    assert client.get("/api/v1/experiments").status_code == 401
    assert client.get("/api/v1/reports").status_code == 401
    assert client.get("/api/v1/system/health").status_code == 401

    # First-run setup creates Operator and returns token
    secret_pw = "OptiAlignSecure#99"
    setup_resp = client.post(
        "/api/v1/auth/setup",
        json={
            "username": "lead.engineer",
            "displayName": "Lead Optical Engineer",
            "password": secret_pw,
        },
    )
    assert setup_resp.status_code == 201
    body = setup_resp.json()
    op_token = body["accessToken"]
    assert body["user"]["role"] == "operator"
    assert body["user"]["username"] == "lead.engineer"
    assert "password" not in str(body).lower()

    # Duplicate setup rejected
    assert (
        client.post(
            "/api/v1/auth/setup",
            json={"username": "second", "displayName": "Second", "password": "AnotherPassword1!"},
        ).status_code
        == 409
    )

    # Verify Argon2id password hash in DB (not plaintext)
    SessionLocal = sessionmaker(bind=engine)
    with SessionLocal() as db:
        user_row = db.scalar(select(UserAccountORM).where(UserAccountORM.username == "lead.engineer"))
        assert user_row is not None
        assert user_row.password_hash.startswith("$argon2id$")
        assert secret_pw not in user_row.password_hash

    # Wrong password rejected
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"username": "lead.engineer", "password": "WrongPassword123"},
        ).status_code
        == 401
    )

    # Valid operator session works and logout revokes token
    op_headers = {"Authorization": f"Bearer {op_token}"}
    assert client.get("/api/v1/auth/me", headers=op_headers).status_code == 200
    assert client.post("/api/v1/auth/logout", headers=op_headers).status_code == 204
    assert client.get("/api/v1/auth/me", headers=op_headers).status_code == 401

    # Re-login works, and forcing expiration invalidates token cleanly
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"username": "lead.engineer", "password": secret_pw},
    )
    assert login_resp.status_code == 200
    new_token = login_resp.json()["accessToken"]
    with SessionLocal() as db:
        rows = db.scalars(select(SessionTokenORM).where(SessionTokenORM.revoked.is_(False))).all()
        assert len(rows) >= 1
        rows[-1].expires_at = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat().replace("+00:00", "Z")
        db.commit()

    expired_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {new_token}"},
    )
    assert expired_resp.status_code == 401

    client.close()
    engine.dispose()


def test_reviewer_read_only_enforcement_audit_history_and_verified_backup(tmp_path: Path):
    db_file = tmp_path / "rbac_audit_backup.db"
    client, engine = make_test_client(db_file, auto_auth=True)

    # Provision read-only Reviewer account
    rev_create = client.post(
        "/api/v1/auth/users",
        json={
            "username": "external.reviewer",
            "displayName": "Presentation Reviewer",
            "role": "reviewer",
            "password": "ReviewerPass!2026",
        },
    )
    assert rev_create.status_code == 201
    assert rev_create.json()["role"] == "reviewer"

    # Operator creates experiment & report
    exp = make_sample_experiment("EXP-SEC-01", "RBAC Test Run")
    assert client.post("/api/v1/experiments", json=exp).status_code == 201

    rpt = client.post(
        "/api/v1/reports/generate",
        json={
            "title": "Approved Synthetic Report",
            "reportType": "single",
            "experimentIds": ["EXP-SEC-01"],
            "save": True,
        },
    )
    assert rpt.status_code == 200
    report_id = rpt.json()["id"]

    # Operator verifies SQLite backup & System Health
    sqlite_resp = client.get("/api/v1/backup/sqlite")
    assert sqlite_resp.status_code == 200
    assert sqlite_resp.headers.get("X-Backup-Verified") == "true"
    assert sqlite_resp.content.startswith(b"SQLite format 3")

    health_details = client.get("/api/v1/system/health")
    assert health_details.status_code == 200
    hd = health_details.json()
    assert hd["dbOk"] is True
    assert hd["dbIntegrityOk"] is True
    assert hd["lastBackupVerified"] is True
    assert hd["lastBackupType"] == "sqlite"
    assert hd["offlineReadyArchitecture"] is True

    # Log in as Reviewer in separate header context
    rev_login = client.post(
        "/api/v1/auth/login",
        json={"username": "external.reviewer", "password": "ReviewerPass!2026"},
    )
    assert rev_login.status_code == 200
    rev_headers = {"Authorization": f"Bearer {rev_login.json()['accessToken']}"}

    # Reviewer CAN view experiments, decisions, analytics, saved reports, and download archived PDF
    assert client.get("/api/v1/experiments", headers=rev_headers).status_code == 200
    assert client.get("/api/v1/experiments/EXP-SEC-01/decisions", headers=rev_headers).status_code == 200
    assert client.get("/api/v1/reports", headers=rev_headers).status_code == 200
    assert client.get(f"/api/v1/reports/{report_id}/pdf", headers=rev_headers).status_code == 200
    assert client.get("/api/v1/analytics", headers=rev_headers).status_code == 200
    assert client.get("/api/v1/system/health", headers=rev_headers).status_code == 200

    # Reviewer MUST be blocked (403) from mutations, deletion, report generation, settings, backup/restore, user provisioning
    assert client.post("/api/v1/experiments", json=make_sample_experiment("EXP-SEC-02", "Forbidden"), headers=rev_headers).status_code == 403
    assert client.patch("/api/v1/experiments/EXP-SEC-01", json={"name": "Tampered"}, headers=rev_headers).status_code == 403
    assert client.delete("/api/v1/experiments/EXP-SEC-01?confirm=true", headers=rev_headers).status_code == 403
    assert client.post("/api/v1/reports/generate", json={"title": "Unauthorized", "reportType": "single", "save": True}, headers=rev_headers).status_code == 403
    assert client.patch(f"/api/v1/reports/{report_id}", json={"title": "Tampered"}, headers=rev_headers).status_code == 403
    assert client.delete(f"/api/v1/reports/{report_id}?confirm=true", headers=rev_headers).status_code == 403
    assert client.put("/api/v1/settings", json={"showGrid": False, "showAnnotations": True, "showVectorOverlay": True, "reducedMotion": False, "navExpanded": False, "bottomPanelHeight": 256, "bottomPanelCollapsed": False}, headers=rev_headers).status_code == 403
    assert client.get("/api/v1/backup/export", headers=rev_headers).status_code == 403
    assert client.get("/api/v1/backup/sqlite", headers=rev_headers).status_code == 403
    assert client.get("/api/v1/audit", headers=rev_headers).status_code == 403
    assert client.post("/api/v1/auth/users", json={"username": "evil", "displayName": "Evil", "role": "operator", "password": "Password123!"}, headers=rev_headers).status_code == 403

    # Verify audit log captures events cleanly without leaking passwords/tokens
    audit_resp = client.get("/api/v1/audit?limit=50")
    assert audit_resp.status_code == 200
    entries = audit_resp.json()
    actions = {e["action"] for e in entries}
    assert "AUTH_SETUP" in actions
    assert "USER_CREATE" in actions
    assert "EXPERIMENT_SAVE" in actions
    assert "REPORT_GENERATE" in actions
    assert "BACKUP_SQLITE" in actions
    assert "AUTH_LOGIN" in actions
    assert "ACCESS_DENIED" in actions

    serialized = str(entries)
    assert "TestOperator!2026" not in serialized
    assert "ReviewerPass!2026" not in serialized

    SessionLocal = sessionmaker(bind=engine)
    with SessionLocal() as db:
        db_logs = db.scalars(select(AuditLogORM)).all()
        assert len(db_logs) == len(entries)

    client.close()
    engine.dispose()
