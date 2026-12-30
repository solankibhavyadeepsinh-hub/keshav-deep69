import sys
from pathlib import Path
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import settings
from app.database import create_sqlite_engine, get_db, init_db
from app.main import create_app


def make_sample_experiment(exp_id: str = "EXP-TEST-001", name: str = "Test Run Alpha") -> dict:
    return {
        "id": exp_id,
        "projectId": "proj-fso-urban",
        "name": name,
        "createdAt": "2026-12-27T10:00:00Z",
        "isPreset": False,
        "isFavorite": False,
        "status": "saved",
        "sourceLabel": "SYNTHETIC LOCAL · TEST",
        "notes": "Synthetic test observation note",
        "profile": {
            "scenario": "marker-displacement",
            "type": "step-disturbance",
            "peakTiltUrad": 220,
            "frequencyHz": 0.45,
            "turbulenceIndex": 0.2,
            "onsetSec": 6.0,
            "controlLoopEnabled": True,
            "relativeBrightnessPct": 88,
            "markerPositionUrad": 165,
            "observationAvailable": True,
            "simulatedObstruction": False,
            "durationSec": 30,
        },
        "frames": [
            {
                "tSec": 0.0,
                "pitchErrUrad": 8.0,
                "yawErrUrad": -5.0,
                "totalAngularErrUrad": 9.4,
                "fsmPitchCmdUrad": -7.4,
                "fsmYawCmdUrad": 4.6,
                "qpdOffsetXUm": -1.8,
                "qpdOffsetYUm": 2.8,
                "rxPowerDbm": -18.7,
                "scintillationIndex": 0.05,
                "trackingState": "ALIGNED",
                "dataValid": True,
                "relativeBrightnessPct": 88.0,
                "markerObservationUrad": 8.0,
                "expectedBrightnessPct": 88.0,
                "expectedMarkerUrad": 165.0,
                "obstructionActive": False,
                "observationAvailable": True,
            },
            {
                "tSec": 6.0,
                "pitchErrUrad": 165.0,
                "yawErrUrad": -75.0,
                "totalAngularErrUrad": 181.2,
                "fsmPitchCmdUrad": -151.8,
                "fsmYawCmdUrad": 69.0,
                "qpdOffsetXUm": -26.2,
                "qpdOffsetYUm": 57.8,
                "rxPowerDbm": -25.6,
                "scintillationIndex": 0.05,
                "trackingState": "THRESHOLD_EXCEEDED",
                "dataValid": True,
                "relativeBrightnessPct": 88.0,
                "markerObservationUrad": 165.0,
                "expectedBrightnessPct": 88.0,
                "expectedMarkerUrad": 165.0,
                "obstructionActive": False,
                "observationAvailable": True,
            },
        ],
        "events": [
            {
                "id": "evt-1",
                "tSec": 6.0,
                "severity": "warning",
                "category": "DISTURBANCE",
                "title": "Marker displacement onset",
                "detail": "Synthetic shift at 6.0s",
            }
        ],
    }


def make_test_client(db_file: Path, auto_auth: bool = True) -> tuple[TestClient, object]:
    engine = create_sqlite_engine(f"sqlite:///{db_file.as_posix()}")
    init_db(engine)
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

    app = create_app()

    def _override_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    client = TestClient(app)
    if auto_auth:
        status_resp = client.get("/api/v1/auth/status")
        if status_resp.status_code == 200 and not status_resp.json()["initialized"]:
            setup_resp = client.post(
                "/api/v1/auth/setup",
                json={
                    "username": "testoperator",
                    "displayName": "Test Operator",
                    "password": "TestOperator!2026",
                },
            )
            assert setup_resp.status_code == 201
            token = setup_resp.json()["accessToken"]
            client.headers.update({"Authorization": f"Bearer {token}"})
        else:
            login_resp = client.post(
                "/api/v1/auth/login",
                json={"username": "testoperator", "password": "TestOperator!2026"},
            )
            if login_resp.status_code == 200:
                token = login_resp.json()["accessToken"]
                client.headers.update({"Authorization": f"Bearer {token}"})
    return client, engine


def test_health_and_crud_lifecycle_and_restart_persistence(tmp_path: Path):
    db_file = tmp_path / "test_optialign.db"
    client1, eng1 = make_test_client(db_file)

    health = client1.get("/api/v1/health")
    assert health.status_code == 200
    assert health.json()["dbOk"] is True
    assert health.json()["dataSource"] == "synthetic_only"

    # Create
    payload = make_sample_experiment()
    created = client1.post("/api/v1/experiments", json=payload)
    assert created.status_code == 201
    assert created.json()["id"] == "EXP-TEST-001"

    # Duplicate without overwrite -> 409
    dup = client1.post("/api/v1/experiments", json=payload)
    assert dup.status_code == 409

    # Update metadata (rename + favorite)
    patched = client1.patch(
        "/api/v1/experiments/EXP-TEST-001",
        json={"name": "Renamed Alpha", "isFavorite": True},
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "Renamed Alpha"
    assert patched.json()["isFavorite"] is True

    # Decision history & export
    decisions = client1.get("/api/v1/experiments/EXP-TEST-001/decisions")
    assert decisions.status_code == 200
    assert len(decisions.json()) >= 2
    csv_resp = client1.get("/api/v1/experiments/EXP-TEST-001/export?format=csv")
    assert csv_resp.status_code == 200
    assert "EXP-TEST-001" in csv_resp.text

    # Save benchmark + failure case
    bm_res = client1.post(
        "/api/v1/benchmarks",
        json={
            "id": "BM-RUN-100",
            "executedAtIso": "2026-12-27T11:00:00Z",
            "mode": "batch",
            "seed": 2026,
            "batchSize": 15,
            "ruleVersion": "optialign-rules-v0.4.0",
            "datasetDescription": "Synthetic benchmark",
            "totalExperiments": 15,
            "config": {"mode": "batch", "seed": 2026},
            "summary": {"totalExperiments": 15},
            "scenarioBreakdown": [],
            "failureCases": [
                {
                    "caseId": "BM-002",
                    "experimentId": "SYNTH-SEED-2026-2",
                    "scenario": "reduced-brightness",
                    "timestampSec": 12.0,
                    "expectedInterpretation": "VERIFY",
                    "methodADecision": "CORRECTION SUGGESTED",
                    "methodBDecision": "VERIFY",
                    "methodBEvidence": "Limited evidence",
                    "disagreementReason": "Reduced brightness false alarm by baseline",
                    "frame": {"tSec": 12.0},
                }
            ],
        },
    )
    assert bm_res.status_code == 201

    # Save preferences
    pref_put = client1.put("/api/v1/settings", json={"showGrid": False, "bottomPanelHeight": 240})
    assert pref_put.status_code == 200

    # Simulate backend restart with a fresh engine & client on the same SQLite file
    client1.close()
    eng1.dispose()

    client2, eng2 = make_test_client(db_file)
    fetched = client2.get("/api/v1/experiments?favorite_only=true&q=Renamed")
    assert fetched.status_code == 200
    assert len(fetched.json()) == 1
    assert fetched.json()[0]["id"] == "EXP-TEST-001"

    bms = client2.get("/api/v1/benchmarks")
    assert bms.status_code == 200
    assert bms.json()[0]["seed"] == 2026
    assert len(bms.json()[0]["failureCases"]) == 1

    prefs_after = client2.get("/api/v1/settings")
    assert prefs_after.status_code == 200
    assert prefs_after.json()["showGrid"] is False

    # Delete requires explicit confirmation
    del_no_confirm = client2.delete("/api/v1/experiments/EXP-TEST-001")
    assert del_no_confirm.status_code == 400

    del_confirm = client2.delete("/api/v1/experiments/EXP-TEST-001?confirm=true")
    assert del_confirm.status_code == 204
    assert client2.get("/api/v1/experiments/EXP-TEST-001").status_code == 404

    client2.close()
    eng2.dispose()


def test_invalid_inputs_and_backup_restore_duplicate_handling(tmp_path: Path):
    db_file = tmp_path / "backup_test.db"
    old_db = settings.db_path
    settings.db_path = str(db_file)
    try:
        client, eng = make_test_client(db_file)

        # Invalid brightness > 100 -> 422
        bad = make_sample_experiment("EXP-BAD-1")
        bad["profile"]["relativeBrightnessPct"] = 180
        assert client.post("/api/v1/experiments", json=bad).status_code == 422

        # Seed 1 experiment and export backup
        orig = make_sample_experiment("EXP-BKP-1", "Original Name")
        assert client.post("/api/v1/experiments", json=orig).status_code == 201

        bundle = client.get("/api/v1/backup/export").json()
        assert len(bundle["experiments"]) == 1

        # SQLite file backup download works
        sqlite_dl = client.get("/api/v1/backup/sqlite")
        assert sqlite_dl.status_code == 200
        assert len(sqlite_dl.content) > 0

        # Modify exported name to test duplicate skip vs overwrite
        modified_bundle = dict(bundle)
        modified_bundle["experiments"][0]["name"] = "Overwritten From Backup"

        # Restore without confirmation -> 409
        no_confirm = client.post(
            "/api/v1/backup/restore",
            json={"bundle": modified_bundle, "conflictMode": "skip", "confirm": False},
        )
        assert no_confirm.status_code == 409

        # Restore with skip -> duplicate skipped, original name preserved
        skip_res = client.post(
            "/api/v1/backup/restore",
            json={"bundle": modified_bundle, "conflictMode": "skip", "confirm": True},
        )
        assert skip_res.status_code == 200
        assert skip_res.json()["skippedDuplicates"] == ["EXP-BKP-1"]
        assert client.get("/api/v1/experiments/EXP-BKP-1").json()["name"] == "Original Name"

        # Restore with overwrite -> updates record
        ow_res = client.post(
            "/api/v1/backup/restore",
            json={"bundle": modified_bundle, "conflictMode": "overwrite", "confirm": True},
        )
        assert ow_res.status_code == 200
        assert ow_res.json()["overwrittenIds"] == ["EXP-BKP-1"]
        assert client.get("/api/v1/experiments/EXP-BKP-1").json()["name"] == "Overwritten From Backup"

        client.close()
        eng.dispose()
    finally:
        settings.db_path = old_db
