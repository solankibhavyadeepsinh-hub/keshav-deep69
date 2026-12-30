import sqlite3
import sys
from pathlib import Path
import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from scripts.reset_operator_password import reset_operator_password_from_prompt
from tests.test_api import make_sample_experiment, make_test_client


def test_private_operator_password_reset_preserves_data_and_revokes_sessions(tmp_path: Path):
    db_file = tmp_path / "reset_test.db"
    client1, eng1 = make_test_client(db_file)
    old_token = client1.headers["Authorization"].split(" ", 1)[1]

    # Seed an experiment & saved report snapshot that must remain untouched across password reset
    exp = make_sample_experiment("EXP-KEEP-01", "Preserved Experiment")
    assert client1.post("/api/v1/experiments", json=exp).status_code == 201
    rpt_resp = client1.post(
        "/api/v1/reports/generate",
        json={"title": "Preserved Report", "reportType": "single", "experimentIds": ["EXP-KEEP-01"], "save": True},
    )
    assert rpt_resp.status_code == 200
    rpt_id = rpt_resp.json()["id"]

    client1.close()
    eng1.dispose()

    # Mismatched passwords must abort cleanly without changing credentials
    bad_inputs = iter(["NewStrongPass!2027", "MismatchPass!2027"])
    with pytest.raises(ValueError, match="did not match"):
        reset_operator_password_from_prompt(
            db_file=db_file,
            username="testoperator",
            secret_reader=lambda _prompt: next(bad_inputs),
        )

    # Valid reset creates verified backup, revokes prior session, updates Argon2 hash, logs sanitized audit
    good_inputs = iter(["RecoveredPass!2027", "RecoveredPass!2027"])
    summary = reset_operator_password_from_prompt(
        db_file=db_file,
        secret_reader=lambda _prompt: next(good_inputs),
    )

    backup_path = Path(str(summary["backupPath"]))
    assert backup_path.exists()
    bcon = sqlite3.connect(str(backup_path))
    assert bcon.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    bcon.close()

    assert summary["username"] == "testoperator"
    assert summary["revokedSessions"] == 1
    assert summary["preservedExperiments"] == 1
    assert summary["preservedReports"] == 1

    # Verify old token is revoked, old password fails, new password works, and data/audit remain intact
    client2, eng2 = make_test_client(db_file, auto_auth=False)

    revoked_probe = client2.get(
        "/api/v1/experiments",
        headers={"Authorization": f"Bearer {old_token}"},
    )
    assert revoked_probe.status_code == 401

    old_pw_login = client2.post(
        "/api/v1/auth/login",
        json={"username": "testoperator", "password": "TestOperator!2026"},
    )
    assert old_pw_login.status_code == 401

    new_pw_login = client2.post(
        "/api/v1/auth/login",
        json={"username": "testoperator", "password": "RecoveredPass!2027"},
    )
    assert new_pw_login.status_code == 200
    new_token = new_pw_login.json()["accessToken"]
    auth_hdr = {"Authorization": f"Bearer {new_token}"}

    assert client2.get("/api/v1/experiments/EXP-KEEP-01", headers=auth_hdr).status_code == 200
    assert client2.get(f"/api/v1/reports/{rpt_id}", headers=auth_hdr).status_code == 200

    audit_rows = client2.get("/api/v1/audit?action=OPERATOR_PASSWORD_RESET_CLI", headers=auth_hdr).json()
    assert len(audit_rows) >= 1
    assert "RecoveredPass" not in audit_rows[0]["detail"]

    client2.close()
    eng2.dispose()
