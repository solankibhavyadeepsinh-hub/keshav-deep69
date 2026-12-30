import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from tests.test_api import make_sample_experiment, make_test_client


def test_empty_analytics_and_empty_report_handling(tmp_path: Path):
    db_file = tmp_path / "empty_reports.db"
    client, eng = make_test_client(db_file)

    analytics = client.get("/api/v1/analytics")
    assert analytics.status_code == 200
    data = analytics.json()
    assert data["experimentCount"] == 0
    assert data["falseRecommendationRate"]["percent"] is None
    assert data["falseRecommendationRate"]["display"].startswith("N/A")
    assert data["missedSimulatedShiftRate"]["percent"] is None

    # Preview report on empty database returns valid snapshot & PDF without dummy values
    rpt = client.post(
        "/api/v1/reports/generate",
        json={"title": "Empty State Check", "reportType": "single", "save": False},
    )
    assert rpt.status_code == 200
    assert rpt.json()["sourceExperimentIds"] == []
    assert "N/A" in rpt.json()["executiveSummary"]

    pdf_resp = client.post(
        "/api/v1/reports/preview-pdf",
        json={"title": "Empty PDF Check", "reportType": "single", "save": False},
    )
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF-1.4")
    assert b"SYNTHETIC SIMULATION" in pdf_resp.content
    assert pdf_resp.content.strip().endswith(b"%%EOF")

    client.close()
    eng.dispose()


def test_report_persistence_multipage_pdf_and_snapshot_immutability(tmp_path: Path):
    db_file = tmp_path / "reports_full.db"
    client1, eng1 = make_test_client(db_file)

    # Create experiment with many distinct decision transitions + benchmark with failure cases
    exp = make_sample_experiment("EXP-RPT-01", "Original Experiment Name")
    # Add 25 alternating frames to guarantee a multi-page PDF across sections & tables
    extra_frames = []
    for i in range(25):
        f = dict(exp["frames"][i % 2])
        f["tSec"] = round(float(i) * 0.5, 1)
        extra_frames.append(f)
    exp["frames"] = extra_frames
    assert client1.post("/api/v1/experiments", json=exp).status_code == 201

    failure_cases = [
        {
            "caseId": f"BM-{i:03d}",
            "experimentId": "EXP-RPT-01",
            "scenario": "reduced-brightness",
            "timestampSec": float(i),
            "expectedInterpretation": "VERIFY",
            "methodADecision": "CORRECTION SUGGESTED",
            "methodBDecision": "VERIFY",
            "methodBEvidence": "Limited evidence",
            "disagreementReason": f"Case {i} reduced brightness disagreement explanation",
            "frame": {"tSec": float(i)},
        }
        for i in range(1, 16)
    ]

    assert (
        client1.post(
            "/api/v1/benchmarks",
            json={
                "id": "BM-RPT-1",
                "executedAtIso": "2026-12-27T12:00:00Z",
                "mode": "batch",
                "seed": 3141,
                "batchSize": 15,
                "ruleVersion": "optialign-rules-v0.4.0",
                "datasetDescription": "Synthetic benchmark",
                "totalExperiments": 15,
                "config": {"mode": "batch", "seed": 3141},
                "summary": {
                    "methodA": {
                        "falseCorrectionRate": {"numerator": 6, "denominator": 12, "percent": 50.0, "display": "50.0% (6/12)"},
                        "missedShiftRate": {"numerator": 3, "denominator": 3, "percent": 100.0, "display": "100.0% (3/3)"},
                        "exactMatchRate": {"numerator": 6, "denominator": 15, "percent": 40.0, "display": "40.0% (6/15)"},
                    },
                    "methodB": {
                        "falseCorrectionRate": {"numerator": 0, "denominator": 12, "percent": 0.0, "display": "0.0% (0/12)"},
                        "missedShiftRate": {"numerator": 0, "denominator": 3, "percent": 0.0, "display": "0.0% (0/3)"},
                        "exactMatchRate": {"numerator": 15, "denominator": 15, "percent": 100.0, "display": "100.0% (15/15)"},
                    },
                },
                "scenarioBreakdown": [],
                "failureCases": failure_cases,
            },
        ).status_code
        == 201
    )

    # Save report snapshot
    saved = client1.post(
        "/api/v1/reports/generate",
        json={
            "title": "Comparative Optical Evaluation",
            "reportType": "comparative",
            "experimentIds": ["EXP-RPT-01"],
            "benchmarkRunId": "BM-RPT-1",
            "reviewerNotes": "Verified synthetic decision trace.",
            "save": True,
        },
    )
    assert saved.status_code == 200
    rpt = saved.json()
    rpt_id = rpt["id"]
    assert rpt["syntheticLabel"] == "SYNTHETIC SIMULATION — NOT FIELD VALIDATED"
    assert len(rpt["traceability"]) >= 3
    assert rpt["traceability"][0]["benchmarkSeed"] == 3141

    # Modify source experiment name AFTER saving report -> saved report snapshot MUST preserve original name
    assert (
        client1.patch(
            "/api/v1/experiments/EXP-RPT-01",
            json={"name": "Mutated Name Later"},
        ).status_code
        == 200
    )

    # Download multi-page PDF and verify multiple /Type /Page objects
    pdf_resp = client1.get(f"/api/v1/reports/{rpt_id}/pdf")
    assert pdf_resp.status_code == 200
    pdf_bytes = pdf_resp.content
    assert pdf_bytes.startswith(b"%PDF-1.4")
    assert pdf_bytes.count(b"/Type /Page ") >= 2
    assert b"Page 2 of" in pdf_bytes
    assert b"Original Experiment Name" in pdf_bytes

    # Simulate restart with fresh client on same DB
    client1.close()
    eng1.dispose()

    client2, eng2 = make_test_client(db_file)
    archive = client2.get("/api/v1/reports?report_type=comparative&q=Comparative")
    assert archive.status_code == 200
    assert len(archive.json()) == 1
    assert archive.json()[0]["experimentSnapshots"][0]["name"] == "Original Experiment Name"

    # Analytics reflects stored records
    analytics = client2.get("/api/v1/analytics").json()
    assert analytics["experimentCount"] == 1
    assert analytics["benchmarkCount"] == 1

    # Rename & export CSV/JSON
    renamed = client2.patch(f"/api/v1/reports/{rpt_id}", json={"title": "Renamed Archive Report"})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Renamed Archive Report"

    csv_exp = client2.get(f"/api/v1/reports/{rpt_id}/export?format=csv")
    assert csv_exp.status_code == 200
    assert "EXP-RPT-01" in csv_exp.text

    # Delete confirmation required
    assert client2.delete(f"/api/v1/reports/{rpt_id}").status_code == 400
    assert client2.delete(f"/api/v1/reports/{rpt_id}?confirm=true").status_code == 204
    assert client2.get(f"/api/v1/reports/{rpt_id}").status_code == 404

    client2.close()
    eng2.dispose()


def test_analytics_excludes_unavailable_and_obstructed_from_rate_denominators(tmp_path: Path):
    db_file = tmp_path / "stratum_audit.db"
    client, eng = make_test_client(db_file)

    exp = make_sample_experiment("EXP-STRATA-01", "stable-observation")
    # 10 frames (step=1): 6 valid non-shift, 2 unavailable, 2 obstructed -> falseRecommendationRate denominator must be 6 (not 10)
    frames = []
    for i in range(10):
        t = round(i * 0.2, 1)
        if i < 2:
            frames.append({
                "tSec": t,
                "pitchErrUrad": 0.0,
                "yawErrUrad": 0.0,
                "totalAngularErrUrad": 0.0,
                "fsmPitchCmdUrad": 0.0,
                "fsmYawCmdUrad": 0.0,
                "qpdOffsetXUm": 0.0,
                "qpdOffsetYUm": 0.0,
                "rxPowerDbm": -75.0,
                "scintillationIndex": 0.0,
                "trackingState": "SIGNAL_LOST",
                "dataValid": False,
                "relativeBrightnessPct": None,
                "markerObservationUrad": None,
                "expectedBrightnessPct": 88.0,
                "expectedMarkerUrad": 6.0,
                "obstructionActive": False,
                "observationAvailable": False,
            })
        elif i < 4:
            frames.append({
                "tSec": t,
                "pitchErrUrad": 0.0,
                "yawErrUrad": 0.0,
                "totalAngularErrUrad": 0.0,
                "fsmPitchCmdUrad": 0.0,
                "fsmYawCmdUrad": 0.0,
                "qpdOffsetXUm": 0.0,
                "qpdOffsetYUm": 0.0,
                "rxPowerDbm": -65.0,
                "scintillationIndex": 0.08,
                "trackingState": "OCCLUDED",
                "dataValid": False,
                "relativeBrightnessPct": 0.0,
                "markerObservationUrad": None,
                "expectedBrightnessPct": 88.0,
                "expectedMarkerUrad": 6.0,
                "obstructionActive": True,
                "observationAvailable": True,
            })
        else:
            frames.append({
                "tSec": t,
                "pitchErrUrad": 4.0,
                "yawErrUrad": 4.5,
                "totalAngularErrUrad": 6.0,
                "fsmPitchCmdUrad": -3.5,
                "fsmYawCmdUrad": -4.0,
                "qpdOffsetXUm": 1.0,
                "qpdOffsetYUm": 1.2,
                "rxPowerDbm": -12.0,
                "scintillationIndex": 0.04,
                "trackingState": "ALIGNED",
                "dataValid": True,
                "relativeBrightnessPct": 90.0,
                "markerObservationUrad": 6.0,
                "expectedBrightnessPct": 90.0,
                "expectedMarkerUrad": 6.0,
                "obstructionActive": False,
                "observationAvailable": True,
            })
    exp["frames"] = frames
    assert client.post("/api/v1/experiments", json=exp).status_code == 201

    analytics = client.get("/api/v1/analytics")
    assert analytics.status_code == 200
    data = analytics.json()
    assert data["sampleSize"] == 10
    assert data["availableStreams"] == 8
    assert data["validObservations"] == 6
    assert data["unavailableObservations"] == 2
    assert data["obstructedObservations"] == 2
    assert data["excludedObservations"] == 4
    assert data["falseRecommendationRate"]["numerator"] == 0
    assert data["falseRecommendationRate"]["denominator"] == 6
    assert data["missedSimulatedShiftRate"]["denominator"] == 0
    assert data["correctUncertaintyResponses"] == 4

    client.close()
    eng.dispose()


def test_multiseed_dedup_and_limitations_in_report_json_csv_and_pdf(tmp_path: Path):
    db_file = tmp_path / "multiseed_reports.db"
    client, eng = make_test_client(db_file)

    exp = make_sample_experiment("EXP-MSEED-01", "marker-displacement")
    assert client.post("/api/v1/experiments", json=exp).status_code == 201

    bm_payload = {
        "id": "BM-MSEED-2026-2030",
        "executedAtIso": "2026-12-28T15:00:00Z",
        "mode": "multi-seed",
        "seed": 2026,
        "batchSize": 25,
        "ruleVersion": "optialign-rules-v0.4.0",
        "datasetDescription": "Synthetic multi-seed benchmark 2026-2030",
        "totalExperiments": 125,
        "config": {"mode": "multi-seed", "seed": 2026, "seeds": [2026, 2027, 2028, 2029, 2030], "batchSize": 25},
        "summary": {
            "seedCount": 5,
            "seedsExecuted": [2026, 2027, 2028, 2029, 2030],
            "deduplication": {
                "totalExecutedCases": 125,
                "uniqueObservationFrames": 121,
                "repeatedObservations": 4,
                "validUniqueObservations": 73,
                "excludedUniqueObservations": 48,
            },
            "methodA": {
                "falseCorrectionRate": {"numerator": 25, "denominator": 50, "percent": 50.0, "display": "50.0% (25/50)"},
                "missedShiftRate": {"numerator": 25, "denominator": 25, "percent": 100.0, "display": "100.0% (25/25)"},
                "exactMatchRate": {"percent": 20.0, "display": "20.0% (25/125)"},
                "validExactMatchRate": {"percent": 33.3, "display": "33.3% (25/75)"},
                "correctUncertaintyCount": 25,
            },
            "methodB": {
                "falseCorrectionRate": {"numerator": 0, "denominator": 50, "percent": 0.0, "display": "0.0% (0/50)"},
                "missedShiftRate": {"numerator": 0, "denominator": 25, "percent": 0.0, "display": "0.0% (0/25)"},
                "exactMatchRate": {"percent": 100.0, "display": "100.0% (125/125)"},
                "validExactMatchRate": {"percent": 100.0, "display": "100.0% (75/75)"},
                "correctUncertaintyCount": 75,
            },
            "uniqueOnlyView": {
                "sampleSize": 121,
                "validCount": 73,
                "excludedCount": 48,
                "methodA": {
                    "falseCorrectionRate": {"display": "49.0% (24/49)"},
                    "missedShiftRate": {"display": "100.0% (24/24)"},
                    "validExactMatchRate": {"display": "32.9% (24/73)"},
                },
                "methodB": {
                    "falseCorrectionRate": {"display": "0.0% (0/49)"},
                    "missedShiftRate": {"display": "0.0% (0/24)"},
                    "validExactMatchRate": {"display": "100.0% (73/73)"},
                },
            },
        },
        "scenarioBreakdown": [],
        "failureCases": [],
    }
    assert client.post("/api/v1/benchmarks", json=bm_payload).status_code == 201

    rpt_resp = client.post(
        "/api/v1/reports/generate",
        json={
            "title": "Multi-Seed Deduplication Report",
            "reportType": "comparative",
            "experimentIds": ["EXP-MSEED-01"],
            "benchmarkRunId": "BM-MSEED-2026-2030",
            "selectedSections": ["executive-summary", "comparison", "traceability", "limitations"],
            "save": True,
        },
    )
    assert rpt_resp.status_code == 200
    snap = rpt_resp.json()
    assert snap["comparisonSummary"]["deduplication"]["totalExecutedCases"] == 125
    assert snap["comparisonSummary"]["deduplication"]["uniqueObservationFrames"] == 121
    assert snap["comparisonSummary"]["deduplication"]["repeatedObservations"] == 4
    assert any("repeated observations" in lim for lim in snap["limitations"])
    assert any("share thresholds with Method B" in lim for lim in snap["limitations"])

    rpt_id = snap["id"]
    csv_resp = client.get(f"/api/v1/reports/{rpt_id}/export?format=csv")
    assert csv_resp.status_code == 200
    assert "unique=121, repeated=4" in csv_resp.text
    assert "Seeds (5): 2026 2027 2028 2029 2030" in csv_resp.text

    pdf_resp = client.get(f"/api/v1/reports/{rpt_id}/pdf")
    assert pdf_resp.status_code == 200
    assert pdf_resp.content.startswith(b"%PDF-1.4")
    assert b"Repeated" in pdf_resp.content and b"Unique" in pdf_resp.content
    assert b"Observation Availability Rate" in pdf_resp.content

    from app.schemas import TelemetryFrameSchema
    from app.services.decision_summary import evaluate_frame_transition

    state, _, _, reason = evaluate_frame_transition(
        TelemetryFrameSchema(
            tSec=12.0,
            pitchErrUrad=20.0,
            yawErrUrad=-3.5,
            totalAngularErrUrad=20.3,
            fsmPitchCmdUrad=-18.4,
            fsmYawCmdUrad=3.2,
            qpdOffsetXUm=-1.2,
            qpdOffsetYUm=7.0,
            rxPowerDbm=-27.0,
            scintillationIndex=0.05,
            trackingState="DEGRADED",
            dataValid=True,
            relativeBrightnessPct=14.2,
            markerObservationUrad=20.0,
            expectedBrightnessPct=31.0,
            expectedMarkerUrad=25.0,
            obstructionActive=False,
            observationAvailable=True,
        )
    )
    assert state == "INSPECT"
    assert "below 15.0% capture floor" in reason
    assert "dataValid remained valid" in reason

    client.close()
    eng.dispose()


def test_direct_benchmark_pdf_endpoint_multiseed_and_dynamic_configs(tmp_path: Path):
    db_file = tmp_path / "direct_benchmark_pdf.db"
    client, eng = make_test_client(db_file)

    # Build a synthetic multi-seed payload matching 5 seeds, 125 cases, 121 unique, 4 repeats, 100 flagged
    failure_cases = []
    for idx in range(1, 101):
        seed = 2026 + ((idx - 1) // 20)
        failure_cases.append(
            {
                "caseId": f"S{seed}-BM-{idx:03d}",
                "experimentId": f"SYNTH-SEED-{seed}-{idx}",
                "seed": seed,
                "scenario": "reduced-brightness" if idx % 2 else "temporary-obstruction",
                "scenarioLabel": "Reduced brightness" if idx % 2 else "Temporary obstruction",
                "timestampSec": 12.0 if idx % 2 else 8.4,
                "expectedInterpretation": "VERIFY" if idx % 2 else "INSPECT",
                "methodADecision": "CORRECTION SUGGESTED",
                "methodBDecision": "VERIFY" if idx % 2 else "INSPECT",
                "methodBEvidence": "Limited evidence" if idx % 2 else "Insufficient data",
                "disagreementReason": (
                    "Method A issued a false correction; Method B issued VERIFY — margin narrow."
                    if idx % 2
                    else "Method A treated 0% brightness as shift; Method B issued INSPECT — occlusion."
                ),
            }
        )

    payload_2026 = {
        "runId": "BM-SEEDS-2026-2030-AUDIT1",
        "executedAtIso": "2026-12-29T07:42:47.198Z",
        "mode": "multi-seed",
        "ruleVersion": "optialign-rules-v0.4.0",
        "datasetDescription": "Synthetic FSO educational dataset (FSO-BENCH-01, 1.2 km, 1550 nm).",
        "evaluationUnit": "Valid unobstructed synthetic frames",
        "seedsExecuted": [2026, 2027, 2028, 2029, 2030],
        "seedCount": 5,
        "sampleSize": 125,
        "availableStreamsCount": 100,
        "validObservationsCount": 75,
        "unavailableObservationsCount": 25,
        "obstructedObservationsCount": 25,
        "excludedObservationsCount": 50,
        "insufficientEvidenceCount": 50,
        "conflictingObservationCount": 0,
        "unresolvedTotalCount": 75,
        "methodDisagreementCount": 75,
        "observationAvailabilityRate": {"numerator": 100, "denominator": 125, "percent": 80.0, "display": "80.0% (100/125)"},
        "deduplication": {
            "totalExecutedCases": 125,
            "uniqueObservationFrames": 121,
            "repeatedObservations": 4,
            "duplicateGroupsCount": 3,
            "validUniqueObservations": 72,
            "excludedUniqueObservations": 49,
            "unavailableUniqueObservations": 25,
            "obstructedUniqueObservations": 24,
            "repeatedPairs": [
                {
                    "duplicateCaseId": "S2029-BM-019",
                    "duplicateSeed": 2029,
                    "firstCaseId": "S2028-BM-014",
                    "firstSeed": 2028,
                    "scenarioLabel": "Temporary obstruction",
                    "stratum": "obstructed",
                    "canonicalFrameHash": "FRM-419A648F",
                }
            ],
        },
        "allExecutedView": {
            "sampleSize": 125,
            "validCount": 75,
            "excludedCount": 50,
            "observationAvailabilityRate": {"display": "80.0% (100/125)"},
            "methodA": {
                "falseCorrectionRate": {"percent": 50.0, "display": "50.0% (25/50)"},
                "missedShiftRate": {"percent": 100.0, "display": "100.0% (25/25)"},
                "exactMatchRate": {"percent": 40.0, "display": "40.0% (50/125)"},
                "validExactMatchRate": {"display": "33.3% (25/75)"},
                "incorrectRecommendationsCount": 75,
                "correctUncertaintyCount": 25,
                "unresolvedCases": {"display": "20.0% (25/125)"},
            },
            "methodB": {
                "falseCorrectionRate": {"percent": 0.0, "display": "0.0% (0/50)"},
                "missedShiftRate": {"percent": 0.0, "display": "0.0% (0/25)"},
                "exactMatchRate": {"percent": 100.0, "display": "100.0% (125/125)"},
                "validExactMatchRate": {"display": "100.0% (75/75)"},
                "incorrectRecommendationsCount": 0,
                "correctUncertaintyCount": 75,
                "unresolvedCases": {"display": "60.0% (75/125)"},
            },
        },
        "uniqueOnlyView": {
            "sampleSize": 121,
            "validCount": 72,
            "excludedCount": 49,
            "methodDisagreementCount": 72,
            "unresolvedTotalCount": 74,
            "observationAvailabilityRate": {"display": "79.3% (96/121)"},
            "methodA": {
                "falseCorrectionRate": {"display": "51.0% (25/49)"},
                "missedShiftRate": {"display": "100.0% (23/23)"},
                "exactMatchRate": {"display": "40.5% (49/121)"},
                "validExactMatchRate": {"display": "33.3% (24/72)"},
                "incorrectRecommendationsCount": 72,
                "correctUncertaintyCount": 25,
                "unresolvedCases": {"display": "20.7% (25/121)"},
            },
            "methodB": {
                "falseCorrectionRate": {"display": "0.0% (0/49)"},
                "missedShiftRate": {"display": "0.0% (0/23)"},
                "exactMatchRate": {"display": "100.0% (121/121)"},
                "validExactMatchRate": {"display": "100.0% (72/72)"},
                "incorrectRecommendationsCount": 0,
                "correctUncertaintyCount": 74,
                "unresolvedCases": {"display": "61.2% (74/121)"},
            },
            "stratumBreakdown": [],
        },
        "scenarioBreakdown": [
            {"label": "Stable observation", "totalCases": 25, "methodACorrect": 25, "methodBCorrect": 25, "methodAFalseCorrections": 0, "methodBFalseCorrections": 0, "methodAMissedShifts": 0, "methodBMissedShifts": 0},
        ],
        "seedBreakdown": [
            {"seed": s, "totalCases": 25, "uniqueFrames": 25 if s <= 2028 else 23, "repeatedObservations": 0 if s <= 2028 else 2, "validObservations": 15, "unavailableObservations": 5, "obstructedObservations": 5, "observationAvailabilityRate": {"display": "80.0% (20/25)"}, "methodAAgreement": {"display": "40.0% (10/25)"}, "methodBAgreement": {"display": "100.0% (25/25)"}, "methodDisagreements": 15, "unresolvedResponses": 15}
            for s in [2026, 2027, 2028, 2029, 2030]
        ],
        "labelIndependenceAudit": {
            "outputsIsolatedFromOracle": True,
            "scenarioLabelsIsolatedFromMethods": True,
            "oracleSharesThresholdsWithMethodB": True,
            "auditSummary": "Method A & B receive blind copies; oracle shares Method B thresholds.",
            "physicalValidationStatus": "NOT PHYSICALLY VALIDATED — Synthetic rule evaluation only.",
        },
        "evaluationLimitations": ["Cross-seed canonical frame check found 4 repeated observation(s)."],
        "failureCases": failure_cases,
    }

    resp = client.post("/api/v1/benchmarks/pdf", json=payload_2026)
    assert resp.status_code == 200
    assert resp.headers["content-disposition"] == 'attachment; filename="bm-seeds-2026-2030-audit1.pdf"'
    raw = resp.content.decode("latin-1")
    assert raw.startswith("%PDF-1.4")
    assert "BM-SEEDS-2026-2030-AUDIT1" in raw
    assert "50/125" in raw
    assert "125/125" in raw
    assert "49/121" in raw
    assert "121/121" in raw
    assert "S2029-BM-019" in raw
    # Confirm zero Unicode replacement '?' inside Tj text commands and all 100 appendix items included
    import re
    tj_texts = re.findall(r"\(((?:[^()\\]|\\.)*)\) Tj", raw)
    assert all("?" not in t for t in tj_texts), "Unexpected '?' glyph replacement in PDF stream"
    for idx in (1, 20, 50, 100):
        expected_id = f"S{2026 + ((idx - 1) // 20)}-BM-{idx:03d}"
        assert sum(1 for t in tj_texts if t == expected_id) == 1, f"Expected exact 1 occurrence of {expected_id}"
    # Confirm continuation pages repeat appendix header 'Case ID' without repeating data rows
    assert sum(1 for t in tj_texts if t == "Case ID") >= 2

    # Second distinct configuration must render dynamically without 2026-2030 leftovers
    payload_alt = dict(payload_2026)
    payload_alt.update(
        {
            "runId": "BM-SEEDS-3001-3002-ALT99",
            "seedsExecuted": [3001, 3002],
            "seedCount": 2,
            "sampleSize": 16,
            "validObservationsCount": 10,
            "excludedObservationsCount": 6,
            "deduplication": {"totalExecutedCases": 16, "uniqueObservationFrames": 16, "repeatedObservations": 0, "duplicateGroupsCount": 0, "repeatedPairs": []},
            "seedBreakdown": [{"seed": 3001, "totalCases": 8, "uniqueFrames": 8, "repeatedObservations": 0, "validObservations": 5, "unavailableObservations": 2, "obstructedObservations": 1, "observationAvailabilityRate": {"display": "75.0% (6/8)"}, "methodAAgreement": {"display": "37.5% (3/8)"}, "methodBAgreement": {"display": "100.0% (8/8)"}, "methodDisagreements": 5, "unresolvedResponses": 5}],
            "failureCases": failure_cases[:4],
        }
    )
    resp_alt = client.post("/api/v1/benchmarks/pdf", json=payload_alt)
    assert resp_alt.status_code == 200
    assert resp_alt.headers["content-disposition"] == 'attachment; filename="bm-seeds-3001-3002-alt99.pdf"'
    raw_alt = resp_alt.content.decode("latin-1")
    assert "BM-SEEDS-3001-3002-ALT99" in raw_alt
    assert "3001, 3002" in raw_alt
    assert "BM-SEEDS-2026-2030-AUDIT1" not in raw_alt

    client.close()
    eng.dispose()
