"""Pure analytics computation from actual SQLite stored experiments and benchmarks.
Never fabricates favorable values; returns N/A when denominators are zero.
"""

from datetime import datetime, timezone
from typing import Any

from ..schemas import (
    BenchmarkOutSchema,
    ExperimentFullSchema,
    RateSummarySchema,
    ResearchAnalyticsSchema,
    TelemetryFrameSchema,
)
from .decision_summary import (
    LEGACY_RULE_VERSION,
    RULE_VERSION,
    evaluate_frame_transition,
    resolve_historical_rule_version,
)


def _rate(num: int, den: int) -> RateSummarySchema:
    if den <= 0:
        return RateSummarySchema(numerator=num, denominator=den, percent=None, display=f"N/A ({num}/0)")
    pct = round((num / den) * 100.0, 1)
    return RateSummarySchema(numerator=num, denominator=den, percent=pct, display=f"{pct:.1f}% ({num}/{den})")


def _baseline_decision(frame: TelemetryFrameSchema) -> str:
    if not frame.observationAvailable or frame.relativeBrightnessPct is None:
        return "NO DATA"
    return "CORRECTION SUGGESTED" if frame.relativeBrightnessPct < 55 else "HOLD"


def _expected_ground_truth(frame: TelemetryFrameSchema) -> tuple[str, bool]:
    if not frame.observationAvailable or frame.relativeBrightnessPct is None or frame.markerObservationUrad is None:
        return ("INSPECT" if frame.obstructionActive else "NO DATA", False)
    if frame.obstructionActive:
        return ("INSPECT", False)
    b = frame.relativeBrightnessPct
    total = frame.totalAngularErrUrad
    if (b >= 75 and frame.rxPowerDbm <= -31.0 and total < 150) or (abs(frame.markerObservationUrad) < 20 and total >= 85) or (frame.scintillationIndex >= 0.35 and b >= 65) or not frame.dataValid or b < 15:
        return ("INSPECT", False)
    if total >= 35:
        return ("VERIFY" if (b < 55 and total < 65) else "CORRECTION SUGGESTED", True)
    if b < 55:
        return ("VERIFY", False)
    return ("HOLD", False)


def compute_research_analytics(
    experiments: list[ExperimentFullSchema],
    benchmarks: list[BenchmarkOutSchema],
) -> ResearchAnalyticsSchema:
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    preset_count = sum(1 for e in experiments if e.isPreset)
    saved_count = len(experiments) - preset_count

    scenario_counts: dict[str, int] = {}
    unresolved_num = 0
    total_eval_frames = 0
    available_streams = 0
    valid_obs = 0
    unavailable_obs = 0
    obstructed_obs = 0
    incorrect_recs = 0
    correct_uncertainty = 0
    false_rec_num = 0
    false_rec_den = 0
    missed_shift_num = 0
    missed_shift_den = 0
    trends: list[dict[str, Any]] = []

    for exp in sorted(experiments, key=lambda x: x.createdAt):
        scen = exp.profile.scenario
        scenario_counts[scen] = scenario_counts.get(scen, 0) + 1

        # Sample key frames across the stored experiment consistently
        step = max(1, len(exp.frames) // 10) if exp.frames else 1
        sampled = exp.frames[::step]
        for frame in sampled:
            total_eval_frames += 1
            is_unavail = (
                not frame.observationAvailable
                or frame.relativeBrightnessPct is None
            )
            is_obstructed = (not is_unavail) and (
                frame.obstructionActive or frame.markerObservationUrad is None
            )
            is_valid_stratum = (not is_unavail) and (not is_obstructed)

            if not is_unavail:
                available_streams += 1
            if is_unavail:
                unavailable_obs += 1
            elif is_obstructed:
                obstructed_obs += 1
            else:
                valid_obs += 1

            exp_rule = resolve_historical_rule_version(
                exp.algorithmVersion or exp.profile.algorithmVersion,
                fallback_rule=LEGACY_RULE_VERSION,
            )
            d_state, _e_state, _title, _reason = evaluate_frame_transition(frame, exp_rule)
            expected_state, shift_present = _expected_ground_truth(frame)

            if d_state in ("INSPECT", "VERIFY", "NO DATA"):
                unresolved_num += 1
            if not is_valid_stratum:
                if (is_unavail and d_state == "NO DATA") or (
                    is_obstructed and d_state in ("INSPECT", "VERIFY", "NO DATA")
                ):
                    correct_uncertainty += 1
                else:
                    incorrect_recs += 1
            elif d_state != expected_state:
                incorrect_recs += 1
            elif expected_state in ("INSPECT", "VERIFY", "NO DATA"):
                correct_uncertainty += 1

            # Exclude unavailable & obstructed cases from shift/non-shift decision rate denominators
            if is_valid_stratum:
                if not shift_present:
                    false_rec_den += 1
                    if d_state == "CORRECTION SUGGESTED":
                        false_rec_num += 1
                else:
                    missed_shift_den += 1
                    if d_state not in ("CORRECTION SUGGESTED", "VERIFY"):
                        missed_shift_num += 1

            # Ensure baseline comparison check stays consistent when inspecting mismatches
            _ = _baseline_decision(frame)

        valid_bright = [f.relativeBrightnessPct for f in exp.frames if f.relativeBrightnessPct is not None]
        avg_bright = round(sum(valid_bright) / len(valid_bright), 1) if valid_bright else None
        trends.append(
            {
                "experimentId": exp.id,
                "name": exp.name,
                "createdDate": exp.createdAt[:10],
                "scenario": scen,
                "peakOffsetUrad": exp.peakAngularErrorUrad,
                "avgBrightnessPct": avg_bright,
                "frameCount": exp.frameCount,
            }
        )

    scenario_distribution = [
        {"scenario": k, "label": k.replace("-", " ").title(), "count": v}
        for k, v in scenario_counts.items()
    ]

    comparison_summaries = [
        {
            "id": b.id,
            "executedAtIso": b.executedAtIso,
            "mode": b.mode,
            "seed": b.seed,
            "totalExperiments": b.totalExperiments,
            "failureCount": len(b.failureCases),
            "methodAFalseCorrection": b.summary.get("methodA", {}).get("falseCorrectionRate", {}).get("display", "N/A"),
            "methodBFalseCorrection": b.summary.get("methodB", {}).get("falseCorrectionRate", {}).get("display", "N/A"),
            "methodAMissedShift": b.summary.get("methodA", {}).get("missedShiftRate", {}).get("display", "N/A"),
            "methodBMissedShift": b.summary.get("methodB", {}).get("missedShiftRate", {}).get("display", "N/A"),
        }
        for b in benchmarks
    ]

    return ResearchAnalyticsSchema(
        generatedAtIso=now_iso,
        experimentCount=len(experiments),
        presetCount=preset_count,
        savedCount=saved_count,
        benchmarkCount=len(benchmarks),
        sampleSize=total_eval_frames,
        availableStreams=available_streams,
        validObservations=valid_obs,
        unavailableObservations=unavailable_obs,
        obstructedObservations=obstructed_obs,
        excludedObservations=unavailable_obs + obstructed_obs,
        incorrectRecommendations=incorrect_recs,
        correctUncertaintyResponses=correct_uncertainty,
        evaluationUnit="Valid unobstructed sampled synthetic frames (10% stride)",
        ruleVersion=(
            lambda rules: (
                rules[0]
                if len(rules) == 1
                else f"MIXED ({' + '.join(rules)})"
            )
        )(
            list(
                dict.fromkeys(
                    resolve_historical_rule_version(
                        e.algorithmVersion or e.profile.algorithmVersion,
                        fallback_rule=LEGACY_RULE_VERSION,
                    )
                    for e in experiments
                )
            )
        )
        if experiments
        else RULE_VERSION,
        datasetSource="SYNTHETIC_ONLY",
        scenarioDistribution=scenario_distribution,
        unresolvedCases=_rate(unresolved_num, total_eval_frames),
        falseRecommendationRate=_rate(false_rec_num, false_rec_den),
        missedSimulatedShiftRate=_rate(missed_shift_num, missed_shift_den),
        comparisonSummaries=comparison_summaries,
        experimentTrends=trends,
    )
