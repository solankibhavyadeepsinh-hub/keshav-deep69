import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from tests.test_api import make_sample_experiment, make_test_client


def test_empty_db_invalid_inputs_failed_export_and_restart_persistence(tmp_path: Path):
    db_file = tmp_path / "phase9_isolated.db"
    client1, eng1 = make_test_client(db_file, auto_auth=False)

    # 1. Fresh empty DB: first-run setup + empty analytics + empty experiments/reports
    setup = client1.post(
        "/api/v1/auth/setup",
        json={
            "username": "phase9.op",
            "displayName": "Phase 9 Operator",
            "password": "Phase9Password!1",
        },
    )
    assert setup.status_code == 201
    token = setup.json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    assert client1.get("/api/v1/experiments", headers=headers).json() == []
    assert client1.get("/api/v1/reports", headers=headers).json() == []

    # 2. Failed export & nonexistent IDs -> clean 404 without crashing
    assert client1.get("/api/v1/experiments/DOES-NOT-EXIST/export?format=csv", headers=headers).status_code == 404
    assert client1.get("/api/v1/reports/RPT-MISSING/pdf", headers=headers).status_code == 404
    assert client1.get("/api/v1/reports/RPT-MISSING/export?format=json", headers=headers).status_code == 404

    # 3. Invalid inputs (out-of-range brightness, invalid restore bundle, unconfirmed delete)
    bad_exp = make_sample_experiment("EXP-BAD-01", "Invalid Brightness")
    bad_exp["frames"][0]["relativeBrightnessPct"] = 140.0
    assert client1.post("/api/v1/experiments", json=bad_exp, headers=headers).status_code == 422

    assert (
        client1.post(
            "/api/v1/backup/restore",
            json={"bundle": {"dataSource": "real_hardware", "experiments": []}, "conflictMode": "skip", "confirm": True},
            headers=headers,
        ).status_code
        == 422
    )

    # 4. Create valid experiment, generate immutable report, export SQLite backup & JSON backup
    exp = make_sample_experiment("EXP-P9-01", "Phase 9 Persistence Run")
    assert client1.post("/api/v1/experiments", json=exp, headers=headers).status_code == 201
    assert client1.delete("/api/v1/experiments/EXP-P9-01", headers=headers).status_code == 400

    rpt = client1.post(
        "/api/v1/reports/generate",
        json={
            "title": "Phase 9 Verification Snapshot",
            "reportType": "single",
            "experimentIds": ["EXP-P9-01"],
            "save": True,
        },
        headers=headers,
    )
    assert rpt.status_code == 200
    report_id = rpt.json()["id"]

    pdf_resp = client1.get(f"/api/v1/reports/{report_id}/pdf", headers=headers)
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF-1.4")

    backup_bundle = client1.get("/api/v1/backup/export", headers=headers).json()
    sqlite_resp = client1.get("/api/v1/backup/sqlite", headers=headers)
    assert sqlite_resp.status_code == 200
    assert sqlite_resp.headers.get("X-Backup-Verified") == "true"

    # Close engine 1 to simulate full backend shutdown
    client1.close()
    eng1.dispose()

    # 5. Reopen same SQLite DB after restart & verify persistence + login + backup restore on fresh DB
    client2, eng2 = make_test_client(db_file, auto_auth=False)
    login = client2.post(
        "/api/v1/auth/login",
        json={"username": "phase9.op", "password": "Phase9Password!1"},
    )
    assert login.status_code == 200
    headers2 = {"Authorization": f"Bearer {login.json()['accessToken']}"}

    exps = client2.get("/api/v1/experiments", headers=headers2).json()
    assert len(exps) == 1 and exps[0]["id"] == "EXP-P9-01"
    rpts = client2.get("/api/v1/reports", headers=headers2).json()
    assert len(rpts) == 1 and rpts[0]["id"] == report_id
    hd = client2.get("/api/v1/system/health", headers=headers2).json()
    assert hd["lastBackupVerified"] is True
    assert hd["experimentCount"] == 1
    assert hd["reportCount"] == 1

    client2.close()
    eng2.dispose()

    # 6. Restore exported bundle onto a separate isolated fresh DB
    restored_db = tmp_path / "phase9_restored.db"
    client3, eng3 = make_test_client(restored_db, auto_auth=True)
    restore_resp = client3.post(
        "/api/v1/backup/restore",
        json={"bundle": backup_bundle, "conflictMode": "skip", "confirm": True},
    )
    assert restore_resp.status_code == 200
    assert restore_resp.json()["importedExperiments"] == 1
    assert client3.get("/api/v1/experiments/EXP-P9-01").status_code == 200

    # 7. Export sanitized Evidence Package and verify embedded PDF & strict credential/personal exclusion
    rpt3 = client3.post(
        "/api/v1/reports/generate",
        json={
            "title": "Evidence Package Target",
            "reportType": "single",
            "experimentIds": ["EXP-P9-01"],
            "save": True,
        },
    )
    assert rpt3.status_code == 200
    rpt3_id = rpt3.json()["id"]

    pkg_resp = client3.get(f"/api/v1/reports/{rpt3_id}/evidence-package")
    assert pkg_resp.status_code == 200
    pkg = pkg_resp.json()
    assert pkg["packageSchema"] == "optialign.evidence-package.v1"
    assert pkg["dataSource"] == "synthetic_only"
    assert len(pkg["syntheticExperiments"]) == 1
    assert pkg["syntheticExperiments"][0]["id"] == "EXP-P9-01"
    assert "evaluationDefinitions" in pkg
    assert "generatedReportPdfBase64" in pkg

    import base64
    pdf_decoded = base64.b64decode(pkg["generatedReportPdfBase64"])
    assert pdf_decoded.startswith(b"%PDF-1.4")

    raw_text = pkg_resp.text.lower()
    assert "testoperator" not in raw_text
    assert "password" not in raw_text
    assert "argon2" not in raw_text
    assert "session_token" not in raw_text

    client3.close()
    eng3.dispose()
