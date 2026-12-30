import csv
import io
import json
import uuid
from datetime import datetime, timezone
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..models import ReportSnapshotORM
from ..schemas import (
    ReportGenerateRequestSchema,
    ReportSnapshotSchema,
    TraceabilityItemSchema,
)
from .analytics_service import compute_research_analytics
from .decision_summary import (
    LEGACY_RULE_VERSION,
    RULE_VERSION,
    compute_decision_history,
    resolve_historical_rule_version,
    sanitize_trims_for_state,
)
from .storage_service import NotFoundError, list_benchmark_runs, list_experiments


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def generate_report_snapshot(
    db: Session, req: ReportGenerateRequestSchema
) -> ReportSnapshotSchema:
    now = _now_iso()
    all_experiments = list_experiments(db)
    all_benchmarks = list_benchmark_runs(db, limit=50)

    if req.experimentIds:
        selected_exps = [e for e in all_experiments if e.id in req.experimentIds]
    else:
        selected_exps = all_experiments[:1] if req.reportType == "single" else all_experiments

    selected_bm = None
    if req.benchmarkRunId:
        selected_bm = next((b for b in all_benchmarks if b.id == req.benchmarkRunId), None)
    elif req.reportType in ("comparative", "failure") and all_benchmarks:
        selected_bm = all_benchmarks[0]

    experiment_snapshots = []
    decision_summary = []
    traceability: list[TraceabilityItemSchema] = []
    exp_rule_versions: dict[str, str] = {}

    for exp in selected_exps:
        exp_rule = resolve_historical_rule_version(
            exp.algorithmVersion or exp.profile.algorithmVersion,
            fallback_rule=LEGACY_RULE_VERSION,
        )
        exp_rule_versions[exp.id] = exp_rule
        valid_bright = [f.relativeBrightnessPct for f in exp.frames if f.relativeBrightnessPct is not None]
        min_bright = f"{min(valid_bright):.1f}%" if valid_bright else "N/A"
        unavail_count = sum(1 for f in exp.frames if not f.observationAvailable)
        experiment_snapshots.append(
            {
                "id": exp.id,
                "name": exp.name,
                "projectId": exp.projectId,
                "scenario": exp.profile.scenario,
                "durationSec": exp.profile.durationSec,
                "relativeBrightnessPct": exp.profile.relativeBrightnessPct,
                "markerPositionUrad": exp.profile.markerPositionUrad,
                "sourceLabel": exp.sourceLabel,
                "algorithmVersion": exp_rule,
                "isLegacyAlgorithm": (exp_rule == LEGACY_RULE_VERSION),
                "frameCount": exp.frameCount,
                "unavailableFrames": unavail_count,
                "peakAngularErrorUrad": exp.peakAngularErrorUrad,
                "minBrightnessPct": min_bright,
                "createdAt": exp.createdAt,
            }
        )

        # Preserve historical persisted decision rows if present for legacy/stored rule; otherwise compute under exp_rule
        decisions = (
            exp.decisions
            if exp.decisions and all(d.ruleVersion == exp_rule for d in exp.decisions)
            else compute_decision_history(exp.frames, rule_version=exp_rule)
        )
        for d in decisions:
            p_trim, y_trim, res_urad = sanitize_trims_for_state(
                d.decisionState, d.pitchTrimUrad, d.yawTrimUrad, d.proposedResidualUrad
            )
            decision_summary.append(
                {
                    "experimentId": exp.id,
                    "tSec": d.tSec,
                    "decisionState": d.decisionState,
                    "evidenceState": d.evidenceState,
                    "recommendationTitle": d.recommendationTitle,
                    "reason": d.reason,
                    "ruleVersion": exp_rule,
                    "pitchTrimUrad": p_trim,
                    "yawTrimUrad": y_trim,
                    "proposedResidualUrad": res_urad,
                }
            )

        traceability.append(
            TraceabilityItemSchema(
                metricLabel=f"Peak Offset ({exp.id})",
                valueDisplay=f"{exp.peakAngularErrorUrad:.1f} urad",
                sourceExperimentId=exp.id,
                datasetSource=exp.sourceLabel,
                ruleVersion=exp_rule,
                benchmarkSeed=selected_bm.seed if selected_bm else None,
                calculationMethod="max(totalAngularErrUrad across stored synthetic frames)",
                numerator=exp.frameCount - unavail_count,
                denominator=exp.frameCount,
                executionTimestamp=exp.createdAt,
            )
        )

    analytics = compute_research_analytics(selected_exps, [selected_bm] if selected_bm else [])
    unique_exp_rules = list(dict.fromkeys(exp_rule_versions.values()))
    if not unique_exp_rules:
        experiment_rule_summary = "N/A"
    elif len(unique_exp_rules) == 1:
        experiment_rule_summary = unique_exp_rules[0]
    else:
        experiment_rule_summary = f"MIXED ({' + '.join(unique_exp_rules)})"

    benchmark_rule_version = selected_bm.ruleVersion if selected_bm is not None else None

    if selected_exps:
        traceability.append(
            TraceabilityItemSchema(
                metricLabel="False Recommendation Rate (Valid Only)",
                valueDisplay=analytics.falseRecommendationRate.display,
                sourceExperimentId=", ".join(e.id for e in selected_exps),
                datasetSource=selected_exps[0].sourceLabel,
                ruleVersion=experiment_rule_summary,
                benchmarkSeed=selected_bm.seed if selected_bm else None,
                calculationMethod="CORRECTION SUGGESTED / valid unobstructed non-shifted sampled frames (excluded unavailable/obstructed)",
                numerator=analytics.falseRecommendationRate.numerator,
                denominator=analytics.falseRecommendationRate.denominator,
                executionTimestamp=now,
            )
        )
        traceability.append(
            TraceabilityItemSchema(
                metricLabel="Missed Simulated Shift Rate (Valid Only)",
                valueDisplay=analytics.missedSimulatedShiftRate.display,
                sourceExperimentId=", ".join(e.id for e in selected_exps),
                datasetSource=selected_exps[0].sourceLabel,
                ruleVersion=experiment_rule_summary,
                benchmarkSeed=selected_bm.seed if selected_bm else None,
                calculationMethod="Missed offset >= 35 urad / valid unobstructed shifted sampled frames",
                numerator=analytics.missedSimulatedShiftRate.numerator,
                denominator=analytics.missedSimulatedShiftRate.denominator,
                executionTimestamp=now,
            )
        )

    failure_cases: list[dict] = []
    comparison_summary = None
    if selected_bm is not None:
        bm_dedup = selected_bm.summary.get("deduplication")
        bm_seeds = selected_bm.summary.get("seedsExecuted") or [selected_bm.seed]
        bm_seed_count = selected_bm.summary.get("seedCount") or len(bm_seeds)
        comparison_summary = {
            "benchmarkId": selected_bm.id,
            "mode": selected_bm.mode,
            "seed": selected_bm.seed,
            "seedCount": bm_seed_count,
            "seedsExecuted": bm_seeds,
            "ruleVersion": selected_bm.ruleVersion,
            "totalExperiments": selected_bm.totalExperiments,
            "deduplication": bm_dedup,
            "allExecutedView": selected_bm.summary.get("allExecutedView"),
            "uniqueOnlyView": selected_bm.summary.get("uniqueOnlyView"),
            "scenarioBreakdown": selected_bm.scenarioBreakdown,
            "seedBreakdown": selected_bm.summary.get("seedBreakdown"),
            "labelIndependenceAudit": selected_bm.summary.get("labelIndependenceAudit"),
            "observationAvailabilityRate": (
                selected_bm.summary.get("observationAvailabilityRate")
                or selected_bm.summary.get("testCompletionRate")
            ),
            "methodA": selected_bm.summary.get("methodA", {}),
            "methodB": selected_bm.summary.get("methodB", {}),
        }
        failure_cases = list(selected_bm.failureCases)
        for fc_model in failure_cases:
            # failureCases items may be Pydantic models or dicts
            fc_dict = fc_model.model_dump() if hasattr(fc_model, "model_dump") else dict(fc_model)
            failure_cases[failure_cases.index(fc_model)] = fc_dict

    if not selected_exps:
        exec_summary = (
            "No stored experiments matched the report selection. "
            "All metrics remain N/A without fabricated synthetic observations."
        )
    else:
        exec_summary = (
            f"Generated {req.reportType} engineering report covering {len(selected_exps)} stored synthetic experiment(s) "
            f"({', '.join(e.id for e in selected_exps)}). Valid observations: {analytics.validObservations}/{analytics.sampleSize} "
            f"({analytics.unavailableObservations} unavailable, {analytics.obstructedObservations} obstructed excluded). "
            f"False recommendation rate (valid only): {analytics.falseRecommendationRate.display}; "
            f"missed simulated shift rate (valid only): {analytics.missedSimulatedShiftRate.display}; "
            f"unresolved observations: {analytics.unresolvedCases.display}."
        )

    limitations = [
        "SYNTHETIC SIMULATION — NOT FIELD VALIDATED.",
        "Expected-label agreement measures consistency against synthetic oracle rules that share thresholds with Method B, not physical truth.",
        "Uncertainty responses (INSPECT / VERIFY / NO DATA) verify conservative deferral under degraded synthetic signals and are distinct from physical link recovery.",
        "No physical optical hardware, camera/QPD telemetry, or atmospheric field measurements are attached.",
    ]
    if comparison_summary and isinstance(comparison_summary.get("deduplication"), dict):
        d = comparison_summary["deduplication"]
        limitations.insert(
            1,
            f"Cross-seed duplicate audit: {d.get('totalExecutedCases', 0)} executed cases, {d.get('uniqueObservationFrames', 0)} unique frames, {d.get('repeatedObservations', 0)} repeated observations across {comparison_summary.get('seedCount', 1)} seed(s).",
        )

    report_id = f"RPT-{uuid.uuid4().hex[:8].upper()}"
    snapshot = ReportSnapshotSchema(
        id=report_id,
        title=req.title.strip(),
        reportType=req.reportType,
        createdAt=now,
        updatedAt=now,
        appVersion=settings.app_version,
        ruleVersion=experiment_rule_summary if selected_exps else (benchmark_rule_version or RULE_VERSION),
        experimentRuleVersions=exp_rule_versions,
        experimentRuleSummary=experiment_rule_summary,
        benchmarkRuleVersion=benchmark_rule_version,
        reviewerNotes=req.reviewerNotes,
        selectedSections=req.selectedSections,
        sourceExperimentIds=[e.id for e in selected_exps],
        benchmarkRunId=selected_bm.id if selected_bm else None,
        executiveSummary=exec_summary,
        experimentSnapshots=experiment_snapshots,
        decisionSummary=decision_summary,
        comparisonSummary=comparison_summary,
        failureCases=failure_cases,
        traceability=traceability,
        limitations=limitations,
    )

    if req.save:
        row = ReportSnapshotORM(
            id=snapshot.id,
            title=snapshot.title,
            report_type=snapshot.reportType,
            created_at=snapshot.createdAt,
            updated_at=snapshot.updatedAt,
            app_version=snapshot.appVersion,
            rule_version=snapshot.ruleVersion,
            reviewer_notes=snapshot.reviewerNotes,
            selected_sections_json=json.dumps(snapshot.selectedSections),
            source_experiment_ids_json=json.dumps(snapshot.sourceExperimentIds),
            benchmark_run_id=snapshot.benchmarkRunId,
            snapshot_json=snapshot.model_dump_json(),
        )
        db.add(row)
        db.commit()

    return snapshot


def list_reports(
    db: Session,
    *,
    q: str | None = None,
    report_type: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
) -> list[ReportSnapshotSchema]:
    stmt = select(ReportSnapshotORM).order_by(ReportSnapshotORM.created_at.desc())
    if report_type and report_type != "all":
        stmt = stmt.where(ReportSnapshotORM.report_type == report_type)
    if date_from:
        stmt = stmt.where(ReportSnapshotORM.created_at >= date_from)
    if date_to:
        stmt = stmt.where(ReportSnapshotORM.created_at <= f"{date_to}T23:59:59Z")

    rows = db.scalars(stmt).all()
    if q and q.strip():
        needle = q.strip().lower()
        rows = [
            r
            for r in rows
            if needle in r.id.lower()
            or needle in r.title.lower()
            or needle in r.source_experiment_ids_json.lower()
        ]
    return [ReportSnapshotSchema.model_validate_json(r.snapshot_json) for r in rows]


def get_report(db: Session, report_id: str) -> ReportSnapshotSchema:
    row = db.get(ReportSnapshotORM, report_id)
    if row is None:
        raise NotFoundError(f"Report '{report_id}' not found")
    return ReportSnapshotSchema.model_validate_json(row.snapshot_json)


def rename_report(db: Session, report_id: str, title: str) -> ReportSnapshotSchema:
    row = db.get(ReportSnapshotORM, report_id)
    if row is None:
        raise NotFoundError(f"Report '{report_id}' not found")
    snap = ReportSnapshotSchema.model_validate_json(row.snapshot_json)
    now = _now_iso()
    updated = snap.model_copy(update={"title": title.strip(), "updatedAt": now})
    row.title = updated.title
    row.updated_at = now
    row.snapshot_json = updated.model_dump_json()
    db.commit()
    return updated


def delete_report(db: Session, report_id: str) -> None:
    row = db.get(ReportSnapshotORM, report_id)
    if row is None:
        raise NotFoundError(f"Report '{report_id}' not found")
    db.delete(row)
    db.commit()


def export_report_csv(report: ReportSnapshotSchema) -> str:
    buf = io.StringIO()
    buf.write(f"# OptiAlign Report Export ({report.syntheticLabel})\n")
    buf.write(f"# Report ID: {report.id}\n")
    buf.write(f"# Title: {report.title}\n")
    buf.write(f"# Generated At: {report.createdAt}\n")
    buf.write(f"# App Version: {report.appVersion} | Report Rule Summary: {report.ruleVersion}\n")
    if report.experimentRuleVersions:
        per_exp = ", ".join(f"{eid}={rv}" for eid, rv in report.experimentRuleVersions.items())
        buf.write(f"# Experiment Rule Versions: {report.experimentRuleSummary} | [{per_exp}]\n")
    buf.write(f"# Linked Benchmark Rule Version: {report.benchmarkRuleVersion or 'NONE (Separate)'}\n")
    comp = report.comparisonSummary or {}
    dedup = comp.get("deduplication") if isinstance(comp, dict) else None
    if comp:
        seeds = comp.get("seedsExecuted") or [comp.get("seed", "N/A")]
        buf.write(f"# Benchmark ID: {comp.get('benchmarkId', 'N/A')} | Seeds ({comp.get('seedCount', len(seeds))}): {' '.join(str(s) for s in seeds)}\n")
    if isinstance(dedup, dict):
        buf.write(
            f"# Duplicate Audit: total={dedup.get('totalExecutedCases', 0)}, unique={dedup.get('uniqueObservationFrames', 0)}, "
            f"repeated={dedup.get('repeatedObservations', 0)}, valid_unique={dedup.get('validUniqueObservations', 0)}, "
            f"excluded_unique={dedup.get('excludedUniqueObservations', 0)}\n"
        )
    for lim in report.limitations:
        buf.write(f"# Limitation: {lim}\n")

    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(
        [
            "metric_label",
            "value_display",
            "source_experiment_id",
            "dataset_source",
            "rule_version",
            "benchmark_seed",
            "calculation_method",
            "numerator",
            "denominator",
            "execution_timestamp",
        ]
    )
    for t in report.traceability:
        writer.writerow(
            [
                t.metricLabel,
                t.valueDisplay,
                t.sourceExperimentId,
                t.datasetSource,
                t.ruleVersion,
                t.benchmarkSeed if t.benchmarkSeed is not None else "N/A",
                t.calculationMethod,
                t.numerator if t.numerator is not None else "N/A",
                t.denominator if t.denominator is not None else "N/A",
                t.executionTimestamp,
            ]
        )
    return buf.getvalue()
