"""Pure business logic for computing synthetic decision history transitions.
Kept strictly separate from SQLAlchemy persistence operations.
"""

import math
from ..schemas import DecisionHistoryEntrySchema, TelemetryFrameSchema

V22_SAFE_65_RULE_VERSION = "optialign-rules-v2.2.0-exp"
V22_BALANCED_62_RULE_VERSION = "optialign-rules-v2.2-62-exp"
LEGACY_RULE_VERSION = "optialign-rules-v0.4.0"
RULE_VERSION = V22_SAFE_65_RULE_VERSION

NON_ACTION_DECISION_STATES = ("VERIFY", "INSPECT", "NO DATA")


def resolve_rule_version(raw: str | None = None) -> str:
    """Resolves explicit simulation rule selector (defaults to Safety-First V2.2-65 for active runs)."""
    if not raw:
        return V22_SAFE_65_RULE_VERSION
    norm = raw.strip().lower()
    if norm in ("v2.2-62", V22_BALANCED_62_RULE_VERSION, "balanced"):
        return V22_BALANCED_62_RULE_VERSION
    if norm in (LEGACY_RULE_VERSION, "v1", "legacy"):
        return LEGACY_RULE_VERSION
    return V22_SAFE_65_RULE_VERSION


def resolve_historical_rule_version(
    raw: str | None = None,
    fallback_rule: str | None = None,
) -> str:
    """Preserves original historical attribution; never silently relabels unversioned V1 records as V2.2."""
    if raw and raw.strip():
        return resolve_rule_version(raw)
    if fallback_rule and fallback_rule.strip():
        return resolve_rule_version(fallback_rule)
    return LEGACY_RULE_VERSION


def sanitize_trims_for_state(
    decision_state: str,
    pitch_trim: float | None,
    yaw_trim: float | None,
    proposed_residual: float | None,
) -> tuple[float | None, float | None, float | None]:
    if decision_state in NON_ACTION_DECISION_STATES:
        return (None, None, None)
    if decision_state == "HOLD":
        return (0.0, 0.0, proposed_residual)
    return (pitch_trim, yaw_trim, proposed_residual)


def compute_observable_rx_deficit_db(
    brightness_pct: float, total_err_urad: float, scint: float, rx_power_dbm: float
) -> float:
    """Exact parity with TypeScript computeObservableRxDeficitDb in decisionEngineV2.ts."""
    brightness_loss_db = (
        24.0
        if brightness_pct <= 0.0
        else 10.0 * math.log10(100.0 / max(5.0, brightness_pct))
    )
    pointing_loss_db = ((total_err_urad / 135.0) ** 2) * 3.8
    expected_rx_dbm = -18.4 - brightness_loss_db - pointing_loss_db - scint * 2.1
    raw_deficit = expected_rx_dbm - rx_power_dbm
    # Match JavaScript Math.round(x * 100) / 100 before threshold comparisons
    return math.floor(raw_deficit * 100.0 + 0.5) / 100.0


def evaluate_frame_with_trims(
    frame: TelemetryFrameSchema, rule_version: str | None = None
) -> tuple[str, str, str, str, float | None, float | None, float | None]:
    """Evaluates synthetic telemetry under frozen V2.2-65 (default), V2.2-62, or legacy v0.4 rules.
    Enforces null trims and residual on VERIFY, INSPECT, and NO DATA.
    """
    resolved = resolve_rule_version(rule_version)
    if resolved == LEGACY_RULE_VERSION:
        return _evaluate_legacy_with_trims(frame)

    floor_pct = 62.0 if resolved == V22_BALANCED_62_RULE_VERSION else 65.0

    if (
        not frame.observationAvailable
        or frame.relativeBrightnessPct is None
        or frame.markerObservationUrad is None
    ):
        return (
            "NO DATA",
            "Insufficient data",
            "Hold actuation (Observation stream unavailable)",
            "Telemetry availability flags or primary optical channels are absent.",
            None,
            None,
            None,
        )

    b = frame.relativeBrightnessPct
    scint = frame.scintillationIndex
    values_finite = all(
        math.isfinite(v)
        for v in (
            frame.pitchErrUrad,
            frame.yawErrUrad,
            frame.totalAngularErrUrad,
            b,
            frame.markerObservationUrad,
            frame.rxPowerDbm,
            scint,
        )
    )
    in_range = 0.0 <= b <= 100.0 and scint >= 0.0
    if not frame.dataValid or not values_finite or not in_range:
        return (
            "INSPECT",
            "Insufficient data",
            "Inspect sensor packet integrity before actuation",
            f"Data validity flag or sensor bounds failed (dataValid={frame.dataValid}, brightness={b}%).",
            None,
            None,
            None,
        )

    if frame.obstructionActive or b < 15.0:
        reason = (
            f"Obstruction flag active with observed brightness {b:.1f}%."
            if frame.obstructionActive
            else f"Observed brightness {b:.1f}% is below capture floor (15.0%)."
        )
        return (
            "INSPECT",
            "Insufficient data",
            "Inspect optical path for beam obstruction",
            reason,
            None,
            None,
            None,
        )

    expected_norm = math.hypot(frame.pitchErrUrad, frame.yawErrUrad)
    vector_mismatch = abs(frame.totalAngularErrUrad - expected_norm)
    marker_diff = abs(frame.markerObservationUrad - frame.pitchErrUrad)
    rx_deficit = compute_observable_rx_deficit_db(
        b, frame.totalAngularErrUrad, scint, frame.rxPowerDbm
    )

    if vector_mismatch > 10.0 or marker_diff > 20.0 or rx_deficit >= 6.0 or scint >= 0.35:
        return (
            "INSPECT",
            "Conflicting observations",
            "Inspect conflicting optical and RF/Rx telemetry",
            (
                f"Cross-channel conflict detected (rxDeficit={rx_deficit:.2f} dB, "
                f"markerDiff={marker_diff:.1f} urad, sigma_I^2={scint:.3f}); inspection required."
            ),
            None,
            None,
            None,
        )

    if b < floor_pct or scint >= 0.25:
        return (
            "VERIFY",
            "Limited evidence",
            "Verify optical link margin before acting",
            f"Safety verification gate triggered (brightness={b:.1f}% vs {floor_pct:.0f}% floor, sigma_I^2={scint:.3f}).",
            None,
            None,
            None,
        )

    if frame.totalAngularErrUrad >= 35.0:
        pitch_trim = round(-frame.pitchErrUrad, 2)
        yaw_trim = round(-frame.yawErrUrad, 2)
        proposed_res = round(max(0.8, frame.totalAngularErrUrad * 0.08), 2)
        return (
            "CORRECTION SUGGESTED",
            "Sufficient evidence",
            "Apply simulated fine-steering trim",
            f"Observable total pointing error {frame.totalAngularErrUrad:.1f} urad >= 35.0 urad under sufficient channel margin.",
            pitch_trim,
            yaw_trim,
            proposed_res,
        )

    return (
        "HOLD",
        "Sufficient evidence",
        "Hold current FSM trim",
        f"Observable total pointing error {frame.totalAngularErrUrad:.1f} urad < 35.0 urad under sufficient channel margin.",
        0.0,
        0.0,
        round(frame.totalAngularErrUrad, 2),
    )


def _evaluate_legacy_with_trims(
    frame: TelemetryFrameSchema,
) -> tuple[str, str, str, str, float | None, float | None, float | None]:
    if not math.isfinite(frame.scintillationIndex):
        return ("NO DATA", "Insufficient data", "Invalid observation input",
                "Non-finite scintillation index.", None, None, None)
    if (
        frame.obstructionActive
        or not frame.observationAvailable
        or frame.relativeBrightnessPct is None
        or frame.markerObservationUrad is None
    ):
        if frame.obstructionActive:
            return (
                "INSPECT",
                "Insufficient data",
                "Inspect Channel Path — Simulated Obstruction",
                "Channel continuity is blocked at the mid-span plane.",
                None,
                None,
                None,
            )
        return (
            "NO DATA",
            "Insufficient data",
            "Hold Advisory — No Observation Data",
            "Synthetic observation availability is false.",
            None,
            None,
            None,
        )

    b = frame.relativeBrightnessPct
    marker = frame.markerObservationUrad
    total_err = frame.totalAngularErrUrad
    scint = frame.scintillationIndex
    if (
        (b >= 75 and frame.rxPowerDbm <= -31.0)
        or (abs(marker) < 20 and (total_err >= 85 or abs(frame.yawErrUrad) >= 85))
        or (scint >= 0.35 and b >= 65)
    ):
        return (
            "INSPECT",
            "Conflicting observations",
            "Inspect Telemetry — Conflicting Observations",
            "Cross-channel synthetic signals disagree; inspection recommended.",
            None,
            None,
            None,
        )
    if not frame.dataValid or b < 15:
        if b < 15 and frame.dataValid:
            reason = (
                f"Relative brightness ({b:.1f}%) dropped below 15.0% capture floor "
                f"(Rx power {frame.rxPowerDbm:.2f} dBm and dataValid remained valid); inspecting signal."
            )
        elif b >= 15 and not frame.dataValid:
            reason = (
                f"Frame validity failed (dataValid=false, Rx power {frame.rxPowerDbm:.2f} dBm) "
                f"while brightness remained {b:.1f}% (>= 15.0%); inspecting telemetry."
            )
        else:
            reason = (
                f"Relative brightness ({b:.1f}% < 15.0%) and frame validity "
                f"(Rx power {frame.rxPowerDbm:.2f} dBm) both failed capture-floor thresholds."
            )
        return (
            "INSPECT",
            "Limited evidence",
            "Inspect Alignment — Signal Near Capture Floor",
            reason,
            None,
            None,
            None,
        )

    evidence = "Limited evidence" if (b < 55 or scint >= 0.25) else "Sufficient evidence"
    if total_err >= 35:
        state = "VERIFY" if (evidence == "Limited evidence" and total_err < 65) else "CORRECTION SUGGESTED"
        if state == "VERIFY":
            return (
                "VERIFY",
                evidence,
                f"Verify ({total_err:.1f} urad)",
                f"Total angular offset ({total_err:.1f} urad) exceeds 35.0 urad nominal band.",
                None,
                None,
                None,
            )
        return (
            "CORRECTION SUGGESTED",
            evidence,
            f"Correction Suggested ({total_err:.1f} urad)",
            f"Total angular offset ({total_err:.1f} urad) exceeds 35.0 urad nominal band.",
            round(-frame.pitchErrUrad * 0.92, 1),
            round(-frame.yawErrUrad * 0.92, 1),
            round(max(0.8, total_err * 0.12), 1),
        )
    if b < 55:
        return (
            "VERIFY",
            "Limited evidence",
            "Verify Link Margin — Reduced Synthetic Brightness",
            f"Reduced brightness ({b:.1f}%) narrows operating margin.",
            None,
            None,
            None,
        )
    return (
        "HOLD",
        "Sufficient evidence",
        "Hold Current Optical Pose (Nominal Lock)",
        f"Angular offset ({total_err:.1f} urad) inside 35.0 urad tolerance.",
        0.0,
        0.0,
        round(total_err * 0.85, 1),
    )


def evaluate_frame_transition(
    frame: TelemetryFrameSchema, rule_version: str | None = None
) -> tuple[str, str, str, str]:
    effective_rule = rule_version if rule_version is not None else LEGACY_RULE_VERSION
    d_state, e_state, title, reason, *_ = evaluate_frame_with_trims(frame, effective_rule)
    return (d_state, e_state, title, reason)


def compute_decision_history(
    frames: list[TelemetryFrameSchema],
    rule_version: str | None = None,
) -> list[DecisionHistoryEntrySchema]:
    resolved = resolve_rule_version(rule_version)
    entries: list[DecisionHistoryEntrySchema] = []
    last_key: tuple[str, str] | None = None

    for idx, frame in enumerate(frames):
        d_state, e_state, title, reason, p_trim, y_trim, res_urad = evaluate_frame_with_trims(
            frame, resolved
        )
        p_trim, y_trim, res_urad = sanitize_trims_for_state(d_state, p_trim, y_trim, res_urad)
        key = (d_state, e_state)
        is_last = idx == len(frames) - 1
        if key != last_key or is_last:
            entries.append(
                DecisionHistoryEntrySchema(
                    tSec=frame.tSec,
                    decisionState=d_state,
                    evidenceState=e_state,
                    recommendationTitle=title,
                    reason=reason,
                    brightnessPct=frame.relativeBrightnessPct,
                    markerObsUrad=frame.markerObservationUrad,
                    ruleVersion=resolved,
                    pitchTrimUrad=p_trim,
                    yawTrimUrad=y_trim,
                    proposedResidualUrad=res_urad,
                )
            )
            last_key = key

    return entries
