import csv
import io
import sqlite3
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.schemas import TelemetryFrameSchema
from app.services.decision_summary import (
    compute_observable_rx_deficit_db,
    evaluate_frame_with_trims,
)
from tests.test_api import make_sample_experiment, make_test_client


def test_phase13a_rx_deficit_rounding_boundary_parity():
    frame = TelemetryFrameSchema(
        tSec=6.0,
        pitchErrUrad=59.9,
        yawErrUrad=0.0,
        totalAngularErrUrad=59.9,
        fsmPitchCmdUrad=0.0,
        fsmYawCmdUrad=0.0,
        qpdOffsetXUm=0.0,
        qpdOffsetYUm=20.9,
        rxPowerDbm=-25.25,
        scintillationIndex=0.05,
        trackingState="TRANSIENT",
        dataValid=True,
        relativeBrightnessPct=100.0,
        markerObservationUrad=59.9,
        expectedBrightnessPct=100.0,
        expectedMarkerUrad=59.9,
        obstructionActive=False,
        observationAvailable=True,
    )
    assert compute_observable_rx_deficit_db(100.0, 59.9, 0.05, -25.25) == 6.0

    for rv in ("optialign-rules-v2.2.0-exp", "optialign-rules-v2.2-62-exp"):
        d_state, e_state, _t, _r, p_trim, y_trim, res_urad = evaluate_frame_with_trims(frame, rv)
        assert d_state == "INSPECT"
        assert e_state == "Conflicting observations"
        assert p_trim is None
        assert y_trim is None
        assert res_urad is None


def test_phase13a_legacy_preservation_atomic_refresh_and_restart(tmp_path: Path):
    db_file = tmp_path / "phase13a_algos.db"
    client1, eng1 = make_test_client(db_file)

    # 1. Legacy payload omitting algorithmVersion preserves V1 attribution (NEVER silently relabeled V2.2)
    legacy_payload = make_sample_experiment("EXP-LEGACY-01", "Legacy Run Without Algo Field")
    assert client1.post("/api/v1/experiments", json=legacy_payload).status_code == 201
    fetched_legacy = client1.get("/api/v1/experiments/EXP-LEGACY-01").json()
    assert fetched_legacy["algorithmVersion"] == "optialign-rules-v0.4.0"
    assert fetched_legacy["isLegacyAlgorithm"] is True

    # 2. V2.2-65 experiment with 63% shifted frame + obstructed + missing frames
    safe_payload = make_sample_experiment("EXP-P13A-SWITCH", "Switchable V2.2 Run")
    safe_payload["algorithmVersion"] = "optialign-rules-v2.2.0-exp"
    safe_payload["profile"]["algorithmVersion"] = "optialign-rules-v2.2.0-exp"
    shifted_63 = dict(safe_payload["frames"][1])
    shifted_63["tSec"] = 2.0
    shifted_63["pitchErrUrad"] = 60.0
    shifted_63["yawErrUrad"] = 0.0
    shifted_63["totalAngularErrUrad"] = 60.0
    shifted_63["markerObservationUrad"] = 60.0
    shifted_63["relativeBrightnessPct"] = 63.0
    shifted_63["rxPowerDbm"] = -21.0
    obstructed = dict(safe_payload["frames"][1])
    obstructed["tSec"] = 4.0
    obstructed["obstructionActive"] = True
    obstructed["relativeBrightnessPct"] = 0.0
    obstructed["markerObservationUrad"] = 0.0
    missing = dict(safe_payload["frames"][1])
    missing["tSec"] = 5.0
    missing["observationAvailable"] = False
    missing["relativeBrightnessPct"] = None
    missing["markerObservationUrad"] = None
    safe_payload["frames"] = [safe_payload["frames"][0], shifted_63, obstructed, missing]

    assert client1.post("/api/v1/experiments", json=safe_payload).status_code == 201

    # Save historical immutable report snapshot under V2.2-65 BEFORE switching
    hist_rpt = client1.post(
        "/api/v1/reports/generate",
        json={
            "title": "Historical Pre-Switch Snapshot",
            "reportType": "single",
            "experimentIds": ["EXP-P13A-SWITCH"],
            "save": True,
        },
    ).json()
    assert hist_rpt["ruleVersion"] == "optialign-rules-v2.2.0-exp"
    assert hist_rpt["decisionSummary"][1]["decisionState"] == "VERIFY"
    assert hist_rpt["decisionSummary"][1]["pitchTrimUrad"] is None

    # Verify V2.2-65 stored decisions: frame at 63% is VERIFY with null trims
    safe_decisions = client1.get("/api/v1/experiments/EXP-P13A-SWITCH/decisions").json()
    assert len(safe_decisions) == 4
    assert safe_decisions[1]["decisionState"] == "VERIFY"
    assert safe_decisions[1]["pitchTrimUrad"] is None
    assert safe_decisions[1]["yawTrimUrad"] is None

    # 3. PATCH algorithmVersion WITHOUT frame replacement -> atomically refreshes decision_history
    patched = client1.patch(
        "/api/v1/experiments/EXP-P13A-SWITCH",
        json={"algorithmVersion": "optialign-rules-v2.2-62-exp"},
    )
    assert patched.status_code == 200
    assert patched.json()["algorithmVersion"] == "optialign-rules-v2.2-62-exp"
    assert len(patched.json()["frames"]) == 4

    client1.close()
    eng1.dispose()

    # Restart verification against same SQLite DB
    client2, eng2 = make_test_client(db_file)
    reloaded = client2.get("/api/v1/experiments/EXP-P13A-SWITCH").json()
    assert reloaded["algorithmVersion"] == "optialign-rules-v2.2-62-exp"

    bal_decisions = client2.get("/api/v1/experiments/EXP-P13A-SWITCH/decisions").json()
    assert all(d["ruleVersion"] == "optialign-rules-v2.2-62-exp" for d in bal_decisions)
    assert bal_decisions[1]["decisionState"] == "CORRECTION SUGGESTED"
    assert bal_decisions[1]["pitchTrimUrad"] == -60.0
    assert bal_decisions[1]["yawTrimUrad"] == -0.0
    # Non-action trims remain null
    assert bal_decisions[2]["decisionState"] == "INSPECT"
    assert bal_decisions[2]["pitchTrimUrad"] is None
    assert bal_decisions[3]["decisionState"] == "NO DATA"
    assert bal_decisions[3]["pitchTrimUrad"] is None

    # Saved historical report snapshot stays untouched under V2.2-65
    saved_hist = client2.get(f"/api/v1/reports/{hist_rpt['id']}").json()
    assert saved_hist["ruleVersion"] == "optialign-rules-v2.2.0-exp"
    assert saved_hist["decisionSummary"][1]["decisionState"] == "VERIFY"

    # Export CSV reflects Balanced decisions & UNAVAILABLE non-action trims
    csv_resp = client2.get("/api/v1/experiments/EXP-P13A-SWITCH/export?format=csv")
    assert csv_resp.status_code == 200
    assert "# Algorithm Version: optialign-rules-v2.2-62-exp" in csv_resp.text
    data_lines = [line for line in csv_resp.text.splitlines() if line and not line.startswith("#")]
    rows = list(csv.DictReader(io.StringIO("\n".join(data_lines))))
    assert rows[1]["decision_state"] == "CORRECTION SUGGESTED"
    assert rows[1]["pitch_trim_urad"] == "-60.00"
    assert rows[2]["decision_state"] == "INSPECT"
    assert rows[2]["pitch_trim_urad"] == "UNAVAILABLE"
    assert rows[3]["decision_state"] == "NO DATA"
    assert rows[3]["pitch_trim_urad"] == "UNAVAILABLE"

    client2.close()
    eng2.dispose()


def test_phase13a_mixed_algorithm_reports_and_sqlite_legacy_migration(tmp_path: Path):
    db_file = tmp_path / "phase13a_mixed.db"
    client, eng = make_test_client(db_file)

    exp_v1 = make_sample_experiment("EXP-MIX-V1", "Legacy Run")
    exp_65 = make_sample_experiment("EXP-MIX-65", "Safety-First Run")
    exp_65["algorithmVersion"] = "optialign-rules-v2.2.0-exp"
    exp_65["profile"]["algorithmVersion"] = "optialign-rules-v2.2.0-exp"
    exp_62 = make_sample_experiment("EXP-MIX-62", "Balanced Run")
    exp_62["algorithmVersion"] = "optialign-rules-v2.2-62-exp"
    exp_62["profile"]["algorithmVersion"] = "optialign-rules-v2.2-62-exp"

    assert client.post("/api/v1/experiments", json=exp_v1).status_code == 201
    assert client.post("/api/v1/experiments", json=exp_65).status_code == 201
    assert client.post("/api/v1/experiments", json=exp_62).status_code == 201

    assert (
        client.post(
            "/api/v1/benchmarks",
            json={
                "id": "BM-MIX-01",
                "executedAtIso": "2026-12-30T12:00:00Z",
                "mode": "batch",
                "seed": 2026,
                "batchSize": 5,
                "ruleVersion": "optialign-rules-v0.4.0",
                "datasetDescription": "Legacy benchmark fixture",
                "totalExperiments": 5,
                "config": {"mode": "batch", "seed": 2026},
                "summary": {},
                "scenarioBreakdown": [],
                "failureCases": [],
            },
        ).status_code
        == 201
    )

    rpt_resp = client.post(
        "/api/v1/reports/generate",
        json={
            "title": "Mixed Algorithm Comparison",
            "reportType": "comparative",
            "experimentIds": ["EXP-MIX-V1", "EXP-MIX-65", "EXP-MIX-62"],
            "benchmarkRunId": "BM-MIX-01",
            "save": True,
        },
    )
    assert rpt_resp.status_code == 200
    rpt = rpt_resp.json()
    assert rpt["experimentRuleVersions"] == {
        "EXP-MIX-V1": "optialign-rules-v0.4.0",
        "EXP-MIX-65": "optialign-rules-v2.2.0-exp",
        "EXP-MIX-62": "optialign-rules-v2.2-62-exp",
    }
    assert rpt["experimentRuleSummary"].startswith("MIXED (")
    assert rpt["benchmarkRuleVersion"] == "optialign-rules-v0.4.0"

    rpt_csv = client.get(f"/api/v1/reports/{rpt['id']}/export?format=csv")
    assert rpt_csv.status_code == 200
    assert "# Experiment Rule Versions: MIXED (" in rpt_csv.text
    assert "# Linked Benchmark Rule Version: optialign-rules-v0.4.0" in rpt_csv.text

    rpt_pdf = client.get(f"/api/v1/reports/{rpt['id']}/pdf")
    assert rpt_pdf.status_code == 200
    assert b"MIXED" in rpt_pdf.content
    assert b"optialign-rules-v0.4.0" in rpt_pdf.content
    assert b"optialign-rules-v2.2.0-exp" in rpt_pdf.content
    assert b"optialign-rules-v2.2-62-exp" in rpt_pdf.content
    assert b"SYNTHETIC SIMULATION" in rpt_pdf.content

    client.close()
    eng.dispose()

    # Verify idempotent column check on pre-Phase-13A SQLite file lacking trim columns
    raw_con = sqlite3.connect(db_file)
    cols = {r[1] for r in raw_con.execute("PRAGMA table_info(decision_history)").fetchall()}
    raw_con.close()
    assert {"pitch_trim_urad", "yaw_trim_urad", "proposed_residual_urad"}.issubset(cols)
