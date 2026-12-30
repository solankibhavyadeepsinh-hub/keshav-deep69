import csv
import io
import json
from datetime import datetime, timezone
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import (
    AppSettingORM,
    BenchmarkFailureCaseORM,
    BenchmarkRunORM,
    DecisionHistoryORM,
    ExperimentORM,
    ObservationORM,
)
from ..schemas import (
    BackupBundleSchema,
    BackupRestoreRequestSchema,
    BenchmarkCreateSchema,
    BenchmarkFailureCaseIn,
    BenchmarkOutSchema,
    DecisionHistoryEntrySchema,
    ExperimentCreateSchema,
    ExperimentFullSchema,
    ExperimentPatchSchema,
    ExperimentSummarySchema,
    PerturbationProfileSchema,
    SyntheticEventSchema,
    TelemetryFrameSchema,
    WorkspacePreferencesSchema,
)
from .decision_summary import (
    LEGACY_RULE_VERSION,
    compute_decision_history,
    evaluate_frame_with_trims,
    resolve_historical_rule_version,
    sanitize_trims_for_state,
)


class ConflictError(Exception):
    """Raised when attempting to overwrite a record without confirmation."""


class NotFoundError(Exception):
    """Raised when a requested entity does not exist."""


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _frames_from_observations(row: ExperimentORM) -> list[TelemetryFrameSchema]:
    return [
        TelemetryFrameSchema(
            tSec=o.t_sec,
            pitchErrUrad=o.pitch_err_urad,
            yawErrUrad=o.yaw_err_urad,
            totalAngularErrUrad=o.total_angular_err_urad,
            fsmPitchCmdUrad=o.fsm_pitch_cmd_urad,
            fsmYawCmdUrad=o.fsm_yaw_cmd_urad,
            qpdOffsetXUm=o.qpd_offset_x_um,
            qpdOffsetYUm=o.qpd_offset_y_um,
            rxPowerDbm=o.rx_power_dbm,
            scintillationIndex=o.scintillation_index,
            trackingState=o.tracking_state,
            dataValid=o.data_valid,
            relativeBrightnessPct=o.relative_brightness_pct,
            markerObservationUrad=o.marker_observation_urad,
            expectedBrightnessPct=o.expected_brightness_pct,
            expectedMarkerUrad=o.expected_marker_urad,
            obstructionActive=o.obstruction_active,
            observationAvailable=o.observation_available,
        )
        for o in row.observations
    ]


def _decisions_from_orm(row: ExperimentORM) -> list[DecisionHistoryEntrySchema]:
    out: list[DecisionHistoryEntrySchema] = []
    for d in row.decisions:
        p_trim, y_trim, res_urad = sanitize_trims_for_state(
            d.decision_state, d.pitch_trim_urad, d.yaw_trim_urad, d.proposed_residual_urad
        )
        out.append(
            DecisionHistoryEntrySchema(
                tSec=d.t_sec,
                decisionState=d.decision_state,
                evidenceState=d.evidence_state,
                recommendationTitle=d.recommendation_title,
                reason=d.reason,
                brightnessPct=d.brightness_pct,
                markerObsUrad=d.marker_obs_urad,
                ruleVersion=d.rule_version,
                pitchTrimUrad=p_trim,
                yawTrimUrad=y_trim,
                proposedResidualUrad=res_urad,
            )
        )
    return out


def _infer_persisted_rule_version(row: ExperimentORM) -> str:
    raw_prof = json.loads(row.profile_json or "{}")
    explicit = raw_prof.get("algorithmVersion")
    decision_rule = row.decisions[0].rule_version if row.decisions else None
    return resolve_historical_rule_version(explicit, fallback_rule=decision_rule)


def _orm_to_summary(row: ExperimentORM) -> ExperimentSummarySchema:
    profile = PerturbationProfileSchema.model_validate_json(row.profile_json)
    persisted_algo = _infer_persisted_rule_version(row)
    profile = profile.model_copy(update={"algorithmVersion": persisted_algo})
    peak = max((obs.total_angular_err_urad for obs in row.observations), default=0.0)
    return ExperimentSummarySchema(
        id=row.id,
        projectId=row.project_id,
        name=row.name,
        createdAt=row.created_at,
        updatedAt=row.updated_at,
        isPreset=row.is_preset,
        isFavorite=row.is_favorite,
        status=row.status,
        sourceLabel=row.source_label,
        algorithmVersion=persisted_algo,
        isLegacyAlgorithm=(persisted_algo == LEGACY_RULE_VERSION),
        notes=row.notes,
        profile=profile,
        frameCount=len(row.observations),
        peakAngularErrorUrad=round(peak, 1),
    )


def _orm_to_full(row: ExperimentORM) -> ExperimentFullSchema:
    summary = _orm_to_summary(row)
    frames = _frames_from_observations(row)
    raw_events = json.loads(row.events_json or "[]")
    events = [SyntheticEventSchema.model_validate(e) for e in raw_events]
    decisions = _decisions_from_orm(row)
    return ExperimentFullSchema(**summary.model_dump(), frames=frames, events=events, decisions=decisions)


def _replace_decisions_only(
    db: Session,
    exp: ExperimentORM,
    frames: list[TelemetryFrameSchema],
    decisions: list[DecisionHistoryEntrySchema] | None = None,
    rule_version: str | None = None,
) -> None:
    exp.decisions.clear()
    db.flush()

    decision_rows = (
        decisions if decisions else compute_decision_history(frames, rule_version=rule_version)
    )
    for d in decision_rows:
        p_trim, y_trim, res_urad = sanitize_trims_for_state(
            d.decisionState, d.pitchTrimUrad, d.yawTrimUrad, d.proposedResidualUrad
        )
        exp.decisions.append(
            DecisionHistoryORM(
                t_sec=d.tSec,
                decision_state=d.decisionState,
                evidence_state=d.evidenceState,
                recommendation_title=d.recommendationTitle,
                reason=d.reason,
                brightness_pct=d.brightnessPct,
                marker_obs_urad=d.markerObsUrad,
                rule_version=d.ruleVersion or resolve_historical_rule_version(rule_version),
                pitch_trim_urad=p_trim,
                yaw_trim_urad=y_trim,
                proposed_residual_urad=res_urad,
            )
        )


def _replace_children(
    db: Session,
    exp: ExperimentORM,
    frames: list[TelemetryFrameSchema],
    decisions: list[DecisionHistoryEntrySchema] | None = None,
    rule_version: str | None = None,
) -> None:
    exp.observations.clear()
    db.flush()

    for f in frames:
        exp.observations.append(
            ObservationORM(
                t_sec=f.tSec,
                pitch_err_urad=f.pitchErrUrad,
                yaw_err_urad=f.yawErrUrad,
                total_angular_err_urad=f.totalAngularErrUrad,
                fsm_pitch_cmd_urad=f.fsmPitchCmdUrad,
                fsm_yaw_cmd_urad=f.fsmYawCmdUrad,
                qpd_offset_x_um=f.qpdOffsetXUm,
                qpd_offset_y_um=f.qpdOffsetYUm,
                rx_power_dbm=f.rxPowerDbm,
                scintillation_index=f.scintillationIndex,
                tracking_state=f.trackingState,
                data_valid=f.dataValid,
                relative_brightness_pct=f.relativeBrightnessPct,
                marker_observation_urad=f.markerObservationUrad,
                expected_brightness_pct=f.expectedBrightnessPct,
                expected_marker_urad=f.expectedMarkerUrad,
                obstruction_active=f.obstructionActive,
                observation_available=f.observationAvailable,
            )
        )

    _replace_decisions_only(db, exp, frames, decisions=decisions, rule_version=rule_version)


def list_experiments(
    db: Session,
    *,
    q: str | None = None,
    scenario: str | None = None,
    status: str | None = None,
    favorite_only: bool = False,
    date_from: str | None = None,
    date_to: str | None = None,
) -> list[ExperimentFullSchema]:
    stmt = select(ExperimentORM).order_by(ExperimentORM.is_preset.desc(), ExperimentORM.created_at.desc())
    if scenario:
        stmt = stmt.where(ExperimentORM.scenario == scenario)
    if status:
        stmt = stmt.where(ExperimentORM.status == status)
    if favorite_only:
        stmt = stmt.where(ExperimentORM.is_favorite.is_(True))
    if date_from:
        stmt = stmt.where(ExperimentORM.created_at >= date_from)
    if date_to:
        stmt = stmt.where(ExperimentORM.created_at <= f"{date_to}T23:59:59Z")

    rows = db.scalars(stmt).all()
    if q and q.strip():
        needle = q.strip().lower()
        rows = [
            r
            for r in rows
            if needle in r.id.lower()
            or needle in r.name.lower()
            or needle in r.scenario.lower()
            or needle in r.notes.lower()
        ]
    return [_orm_to_full(r) for r in rows]


def get_experiment(db: Session, experiment_id: str) -> ExperimentFullSchema:
    row = db.get(ExperimentORM, experiment_id)
    if row is None:
        raise NotFoundError(f"Experiment '{experiment_id}' not found")
    return _orm_to_full(row)


def create_or_upsert_experiment(
    db: Session, payload: ExperimentCreateSchema
) -> ExperimentFullSchema:
    existing = db.get(ExperimentORM, payload.id)
    now = _now_iso()
    decision_fallback = payload.decisions[0].ruleVersion if payload.decisions else None
    eff_algo = resolve_historical_rule_version(
        payload.algorithmVersion or payload.profile.algorithmVersion,
        fallback_rule=decision_fallback,
    )
    eff_profile = payload.profile.model_copy(update={"algorithmVersion": eff_algo})

    if existing is not None:
        if not payload.overwrite:
            raise ConflictError(f"Experiment '{payload.id}' already exists")
        existing.project_id = payload.projectId
        existing.name = payload.name
        existing.updated_at = now
        existing.is_preset = payload.isPreset
        existing.is_favorite = payload.isFavorite
        existing.status = "preset" if payload.isPreset else payload.status
        existing.source_label = payload.sourceLabel
        existing.notes = payload.notes
        existing.scenario = eff_profile.scenario
        existing.profile_json = eff_profile.model_dump_json()
        existing.events_json = json.dumps([e.model_dump() for e in payload.events])
        _replace_children(db, existing, payload.frames, payload.decisions, rule_version=eff_algo)
        db.commit()
        db.refresh(existing)
        return _orm_to_full(existing)

    row = ExperimentORM(
        id=payload.id,
        project_id=payload.projectId,
        name=payload.name,
        created_at=payload.createdAt,
        updated_at=now,
        is_preset=payload.isPreset,
        is_favorite=payload.isFavorite,
        status="preset" if payload.isPreset else payload.status,
        source_label=payload.sourceLabel,
        notes=payload.notes,
        scenario=eff_profile.scenario,
        profile_json=eff_profile.model_dump_json(),
        events_json=json.dumps([e.model_dump() for e in payload.events]),
    )
    db.add(row)
    _replace_children(db, row, payload.frames, payload.decisions, rule_version=eff_algo)
    db.commit()
    db.refresh(row)
    return _orm_to_full(row)


def update_experiment(
    db: Session, experiment_id: str, patch: ExperimentPatchSchema
) -> ExperimentFullSchema:
    row = db.get(ExperimentORM, experiment_id)
    if row is None:
        raise NotFoundError(f"Experiment '{experiment_id}' not found")

    prev_algo = _infer_persisted_rule_version(row)
    next_algo = prev_algo
    algo_changed = False

    if patch.name is not None:
        row.name = patch.name
    if patch.notes is not None:
        row.notes = patch.notes
    if patch.isFavorite is not None:
        row.is_favorite = patch.isFavorite
    if patch.status is not None:
        row.status = patch.status
    if patch.sourceLabel is not None:
        row.source_label = patch.sourceLabel
    if patch.profile is not None:
        explicit_next = patch.algorithmVersion or patch.profile.algorithmVersion
        next_algo = (
            resolve_historical_rule_version(explicit_next, fallback_rule=prev_algo)
            if explicit_next is not None
            else prev_algo
        )
        algo_changed = next_algo != prev_algo
        eff_profile = patch.profile.model_copy(update={"algorithmVersion": next_algo})
        row.scenario = eff_profile.scenario
        row.profile_json = eff_profile.model_dump_json()
    elif patch.algorithmVersion is not None:
        current_prof = PerturbationProfileSchema.model_validate_json(row.profile_json)
        next_algo = resolve_historical_rule_version(
            patch.algorithmVersion, fallback_rule=prev_algo
        )
        algo_changed = next_algo != prev_algo
        row.profile_json = current_prof.model_copy(
            update={"algorithmVersion": next_algo}
        ).model_dump_json()
    if patch.events is not None:
        row.events_json = json.dumps([e.model_dump() for e in patch.events])
    if patch.frames is not None:
        _replace_children(db, row, patch.frames, rule_version=next_algo)
    elif algo_changed:
        # Atomically refresh active decision_history when algorithmVersion changes without frame replacement
        frames_from_obs = _frames_from_observations(row)
        _replace_decisions_only(db, row, frames_from_obs, rule_version=next_algo)

    row.updated_at = _now_iso()
    db.commit()
    db.refresh(row)
    return _orm_to_full(row)


def delete_experiment(db: Session, experiment_id: str) -> None:
    row = db.get(ExperimentORM, experiment_id)
    if row is None:
        raise NotFoundError(f"Experiment '{experiment_id}' not found")
    if row.is_preset:
        raise ConflictError("Preset educational experiments cannot be deleted")
    db.delete(row)
    db.commit()


def get_decision_history(
    db: Session, experiment_id: str
) -> list[DecisionHistoryEntrySchema]:
    row = db.get(ExperimentORM, experiment_id)
    if row is None:
        raise NotFoundError(f"Experiment '{experiment_id}' not found")
    return _decisions_from_orm(row)


def export_experiment_csv(exp: ExperimentFullSchema) -> str:
    resolved_rule = resolve_historical_rule_version(
        exp.algorithmVersion or exp.profile.algorithmVersion
    )
    buf = io.StringIO()
    buf.write("# OptiAlign Synthetic Observation Export (Backend SQLite)\n")
    buf.write(f"# Experiment ID: {exp.id}\n")
    buf.write(f"# Experiment Name: {exp.name}\n")
    buf.write(f"# Scenario: {exp.profile.scenario}\n")
    buf.write(f"# Algorithm Version: {resolved_rule}\n")
    buf.write(f"# Data Source: {exp.sourceLabel}\n")
    buf.write("# Provenance: SYNTHETIC_SIMULATION_ONLY\n")

    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(
        [
            "timestamp_s",
            "scenario",
            "observation_available",
            "obstruction_active",
            "relative_brightness_pct",
            "marker_observation_urad",
            "expected_marker_urad",
            "pitch_error_urad",
            "yaw_error_urad",
            "total_offset_urad",
            "est_rx_power_dbm",
            "tracking_state",
            "rule_version",
            "decision_state",
            "evidence_state",
            "pitch_trim_urad",
            "yaw_trim_urad",
            "proposed_residual_urad",
        ]
    )
    for f in exp.frames:
        d_state, e_state, _t, _r, p_trim, y_trim, res_urad = evaluate_frame_with_trims(
            f, resolved_rule
        )
        is_action = d_state in ("CORRECTION SUGGESTED", "HOLD")
        writer.writerow(
            [
                f"{f.tSec:.1f}",
                exp.profile.scenario,
                f.observationAvailable,
                f.obstructionActive,
                f"{f.relativeBrightnessPct:.1f}" if f.relativeBrightnessPct is not None else "UNAVAILABLE",
                f"{f.markerObservationUrad:.1f}" if f.markerObservationUrad is not None else "UNAVAILABLE",
                f"{f.expectedMarkerUrad:.1f}",
                f"{f.pitchErrUrad:.1f}",
                f"{f.yawErrUrad:.1f}",
                f"{f.totalAngularErrUrad:.1f}",
                f"{f.rxPowerDbm:.2f}",
                f.trackingState,
                resolved_rule,
                d_state,
                e_state,
                f"{p_trim:.2f}" if (is_action and p_trim is not None) else "UNAVAILABLE",
                f"{y_trim:.2f}" if (is_action and y_trim is not None) else "UNAVAILABLE",
                f"{res_urad:.2f}" if (is_action and res_urad is not None) else "UNAVAILABLE",
            ]
        )
    return buf.getvalue()


def save_benchmark_run(
    db: Session, payload: BenchmarkCreateSchema
) -> BenchmarkOutSchema:
    existing = db.get(BenchmarkRunORM, payload.id)
    if existing is not None:
        db.delete(existing)
        db.flush()

    row = BenchmarkRunORM(
        id=payload.id,
        executed_at_iso=payload.executedAtIso,
        mode=payload.mode,
        seed=payload.seed,
        batch_size=payload.batchSize,
        rule_version=payload.ruleVersion,
        dataset_description=payload.datasetDescription,
        total_experiments=payload.totalExperiments,
        config_json=json.dumps(payload.config),
        summary_json=json.dumps(payload.summary),
        scenario_breakdown_json=json.dumps(payload.scenarioBreakdown),
    )
    for fc in payload.failureCases:
        row.failure_cases.append(
            BenchmarkFailureCaseORM(
                case_id=fc.caseId,
                experiment_id=fc.experimentId,
                scenario=fc.scenario,
                timestamp_sec=fc.timestampSec,
                expected_interpretation=fc.expectedInterpretation,
                method_a_decision=fc.methodADecision,
                method_b_decision=fc.methodBDecision,
                method_b_evidence=fc.methodBEvidence,
                disagreement_reason=fc.disagreementReason,
                frame_json=json.dumps(fc.frame),
            )
        )
    db.add(row)
    db.commit()
    return payload


def list_benchmark_runs(db: Session, limit: int = 25) -> list[BenchmarkOutSchema]:
    stmt = (
        select(BenchmarkRunORM)
        .order_by(BenchmarkRunORM.executed_at_iso.desc())
        .limit(limit)
    )
    rows = db.scalars(stmt).all()
    return [
        BenchmarkOutSchema(
            id=r.id,
            executedAtIso=r.executed_at_iso,
            mode=r.mode,
            seed=r.seed,
            batchSize=r.batch_size,
            ruleVersion=r.rule_version,
            datasetDescription=r.dataset_description,
            totalExperiments=r.total_experiments,
            config=json.loads(r.config_json),
            summary=json.loads(r.summary_json),
            scenarioBreakdown=json.loads(r.scenario_breakdown_json),
            failureCases=[
                BenchmarkFailureCaseIn(
                    caseId=fc.case_id,
                    experimentId=fc.experiment_id,
                    scenario=fc.scenario,
                    timestampSec=fc.timestamp_sec,
                    expectedInterpretation=fc.expected_interpretation,
                    methodADecision=fc.method_a_decision,
                    methodBDecision=fc.method_b_decision,
                    methodBEvidence=fc.method_b_evidence,
                    disagreementReason=fc.disagreement_reason,
                    frame=json.loads(fc.frame_json),
                )
                for fc in r.failure_cases
            ],
        )
        for r in rows
    ]


def get_preferences(db: Session) -> WorkspacePreferencesSchema:
    row = db.get(AppSettingORM, "workspace_preferences")
    if row is None:
        return WorkspacePreferencesSchema()
    return WorkspacePreferencesSchema.model_validate_json(row.value_json)


def save_preferences(
    db: Session, prefs: WorkspacePreferencesSchema
) -> WorkspacePreferencesSchema:
    now = _now_iso()
    row = db.get(AppSettingORM, "workspace_preferences")
    if row is None:
        row = AppSettingORM(
            key="workspace_preferences",
            value_json=prefs.model_dump_json(),
            updated_at=now,
        )
        db.add(row)
    else:
        row.value_json = prefs.model_dump_json()
        row.updated_at = now
    db.commit()
    return prefs


def export_backup_bundle(db: Session) -> BackupBundleSchema:
    exps = list_experiments(db)
    exp_creates = [
        ExperimentCreateSchema(
            id=e.id,
            projectId=e.projectId,
            name=e.name,
            createdAt=e.createdAt,
            isPreset=e.isPreset,
            isFavorite=e.isFavorite,
            status="preset" if e.isPreset else (e.status if e.status in ("preset", "saved", "archived") else "saved"),
            sourceLabel=e.sourceLabel,
            notes=e.notes,
            profile=e.profile,
            frames=e.frames,
            events=e.events,
            overwrite=False,
        )
        for e in exps
    ]
    benchmarks = [
        BenchmarkCreateSchema(**b.model_dump())
        for b in list_benchmark_runs(db, limit=100)
    ]
    prefs = get_preferences(db)
    return BackupBundleSchema(
        exportedAtIso=_now_iso(),
        experiments=exp_creates,
        benchmarks=benchmarks,
        preferences=prefs,
    )


def restore_backup_bundle(
    db: Session, req: BackupRestoreRequestSchema
) -> dict[str, int | list[str]]:
    if not req.confirm:
        raise ConflictError("Explicit restore confirmation is required before importing backup records")

    imported_exps = 0
    skipped_duplicates: list[str] = []
    overwritten_ids: list[str] = []

    for exp in req.bundle.experiments:
        existing = db.get(ExperimentORM, exp.id)
        if existing is not None:
            if req.conflictMode == "skip":
                skipped_duplicates.append(exp.id)
                continue
            overwritten_ids.append(exp.id)
            create_or_upsert_experiment(
                db, exp.model_copy(update={"overwrite": True})
            )
            imported_exps += 1
        else:
            create_or_upsert_experiment(db, exp)
            imported_exps += 1

    imported_benchmarks = 0
    for bm in req.bundle.benchmarks:
        existing_bm = db.get(BenchmarkRunORM, bm.id)
        if existing_bm is not None and req.conflictMode == "skip":
            continue
        save_benchmark_run(db, bm)
        imported_benchmarks += 1

    if req.bundle.preferences is not None:
        save_preferences(db, req.bundle.preferences)

    return {
        "importedExperiments": imported_exps,
        "importedBenchmarks": imported_benchmarks,
        "skippedDuplicates": skipped_duplicates,
        "overwrittenIds": overwritten_ids,
    }
