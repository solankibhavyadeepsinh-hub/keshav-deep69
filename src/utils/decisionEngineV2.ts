import type {
  DecisionEvaluation,
  OpticalProject,
  TelemetryFrame,
} from '../types/optialign.ts';

/**
 * Frozen experimental Method B v2 rule parameters (tuned strictly on development seeds 8101-8102).
 * Uses ONLY observable TelemetryFrame fields; never reads scenario IDs or expected/truth metadata,
 * and never treats derived QPD coordinates (qpdOffsetXUm/YUm) as independent evidence.
 */
export const METHOD_B_V2_RULE_VERSION = 'optialign-rules-v2.0.0-exp';

export const METHOD_B_V2_FROZEN_THRESHOLDS = {
  nominalAngularBandUrad: 35.0,
  proportionalGain: 0.92,
  captureFloorBrightnessPct: 15.0,
  lowBrightnessVerifyFloorPct: 45.0,
  pitchMarkerConsistencyToleranceUrad: 20.0,
  vectorNormToleranceUrad: 5.0,
  rxDeficitConflictDb: 6.0,
  scintillationLimitedThreshold: 0.25,
  scintillationConflictThreshold: 0.35,
} as const;

function isFiniteNumber(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Computes link-budget expected Rx optical power (dBm) purely from observable
 * brightness, angular offset, and scintillation index to detect stray-light glare
 * or uncoupled channel fade without relying on brightness-only thresholds.
 */
export function computeObservableRxDeficitDb(
  brightnessPct: number,
  totalAngularErrUrad: number,
  scintillationIndex: number,
  observedRxPowerDbm: number,
): number {
  const brightnessLossDb =
    brightnessPct <= 0 ? 24.0 : 10.0 * Math.log10(100 / Math.max(5, brightnessPct));
  const pointingLossDb = Math.pow(totalAngularErrUrad / 135, 2) * 3.8;
  const scintLossDb = scintillationIndex * 2.1;
  const expectedRxDbm = -18.4 - brightnessLossDb - pointingLossDb - scintLossDb;
  return Math.round((expectedRxDbm - observedRxPowerDbm) * 100) / 100;
}

/**
 * Experimental Method B v2 evaluator (Phase 12B).
 * Strictly label-blind: inspects only observable TelemetryFrame channels and OpticalProject geometry.
 */
export function evaluateDecisionV2(
  frame: TelemetryFrame,
  project: OpticalProject,
): DecisionEvaluation {
  const timestampSec = isFiniteNumber(frame.tSec) ? frame.tSec : 0;
  const missingInformation: string[] = [
    'Physical bench hardware telemetry (simulation mode only)',
  ];

  // 1. Numeric integrity check on all required observable channels
  const hasInvalidNumbers =
    !isFiniteNumber(frame.pitchErrUrad) ||
    !isFiniteNumber(frame.yawErrUrad) ||
    !isFiniteNumber(frame.totalAngularErrUrad) ||
    !isFiniteNumber(frame.rxPowerDbm) ||
    !isFiniteNumber(frame.scintillationIndex) ||
    (frame.relativeBrightnessPct !== null &&
      (!isFiniteNumber(frame.relativeBrightnessPct) ||
        frame.relativeBrightnessPct < 0 ||
        frame.relativeBrightnessPct > 100));

  if (hasInvalidNumbers) {
    return {
      timestampSec,
      decisionState: 'NO DATA',
      evidenceState: 'Insufficient data',
      evidenceExplanation:
        'One or more observable telemetry fields contain invalid or out-of-bounds values, preventing safe evaluation.',
      recommendationTitle: 'Do Not Act — Invalid Observation Input',
      reason:
        'Input validation rejected non-finite or out-of-bounds observable telemetry. Holding advisory until valid observations resume.',
      supportingObservations: [`Timestamp: ${timestampSec.toFixed(1)} s`],
      missingInformation: [
        'Valid bounded brightness (0–100%) and finite angular/power observations',
        ...missingInformation,
      ],
      dataValidity: 'INVALID INPUT',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      rulesTrace: [
        {
          label: 'Numeric Bounds Check',
          observation: 'Out-of-bounds or non-finite value',
          threshold: 'Finite bounded observable telemetry',
          provenance: 'unavailable',
        },
      ],
      disclaimer:
        'Experimental v2 synthetic rule output only. Not verified against physical optical hardware.',
    };
  }

  // 2. Missing observation stream or explicit obstruction flag
  if (
    !frame.observationAvailable ||
    frame.relativeBrightnessPct === null ||
    frame.markerObservationUrad === null ||
    frame.obstructionActive
  ) {
    if (frame.obstructionActive) {
      return {
        timestampSec,
        decisionState: 'INSPECT',
        evidenceState: 'Insufficient data',
        evidenceExplanation:
          'Simulated optical obstruction flag indicates channel occlusion, suspending tracking and steering actuation.',
        recommendationTitle: 'Inspect Channel Path — Simulated Obstruction',
        reason:
          'Channel continuity is reported occluded at the optical bench plane. Steering actuation is suspended until clear line-of-sight resumes.',
        supportingObservations: [
          `Channel continuity: OCCLUDED at T = ${timestampSec.toFixed(1)} s`,
          `Relative brightness: ${(frame.relativeBrightnessPct ?? 0).toFixed(1)}%`,
        ],
        missingInformation: [
          'Unobstructed receiver centroid & marker observation',
          ...missingInformation,
        ],
        dataValidity: 'OBSTRUCTED',
        pitchTrimUrad: null,
        yawTrimUrad: null,
        proposedResidualUrad: null,
        rulesTrace: [
          {
            label: 'Path Obstruction Flag',
            observation: 'OCCLUDED',
            threshold: 'Clear line-of-sight required',
            provenance: 'simulated-input',
          },
        ],
        disclaimer:
          'Experimental v2 synthetic rule output only. Physical shutter interlocks are not connected.',
      };
    }

    return {
      timestampSec,
      decisionState: 'NO DATA',
      evidenceState: 'Insufficient data',
      evidenceExplanation:
        'Receiver observation telemetry is unavailable at this timestamp. Without brightness and marker inputs, alignment state cannot be determined.',
      recommendationTitle: 'Hold Advisory — No Observation Data',
      reason:
        'Observable telemetry stream is marked UNAVAILABLE. OptiAlign refuses to extrapolate unmeasured coordinates.',
      supportingObservations: [`Timestamp: ${timestampSec.toFixed(1)} s`, 'Observation stream: UNAVAILABLE'],
      missingInformation: [
        'Relative brightness (%)',
        '1D pitch marker observation (µrad)',
        ...missingInformation,
      ],
      dataValidity: 'UNAVAILABLE',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      rulesTrace: [
        {
          label: 'Observation Availability',
          observation: 'UNAVAILABLE',
          threshold: 'Active synthetic stream required',
          provenance: 'unavailable',
        },
      ],
      disclaimer:
        'Experimental v2 synthetic rule output only. Missing observations are never interpolated as measured truth.',
    };
  }

  const brightness = frame.relativeBrightnessPct;
  const markerObs = frame.markerObservationUrad;
  const totalErr = frame.totalAngularErrUrad;
  const scint = frame.scintillationIndex;
  const rxPower = frame.rxPowerDbm;

  // 3. Cross-signal observable consistency checks:
  // (a) Intra-pitch consistency: compare 1D pitch marker ONLY against observable pitchErrUrad
  //     (never flagging legitimate orthogonal pure-yaw shifts and never claiming derived QPD values as independent sensors).
  const pitchMarkerDiff = Math.abs(markerObs - frame.pitchErrUrad);
  const pitchMarkerMismatch =
    pitchMarkerDiff >= METHOD_B_V2_FROZEN_THRESHOLDS.pitchMarkerConsistencyToleranceUrad;

  // (b) Vector norm sanity check between observed components and reported total angular error
  const expectedNorm = Math.hypot(frame.pitchErrUrad, frame.yawErrUrad);
  const vectorNormMismatch =
    Math.abs(totalErr - expectedNorm) >= METHOD_B_V2_FROZEN_THRESHOLDS.vectorNormToleranceUrad;

  // (c) Continuous link-budget residual: detects stray-light interference & uncoupled Rx fade across all brightness levels
  const rxDeficitDb = computeObservableRxDeficitDb(brightness, totalErr, scint, rxPower);
  const rxDeficitConflict = rxDeficitDb >= METHOD_B_V2_FROZEN_THRESHOLDS.rxDeficitConflictDb;

  // (d) Unconditional severe scintillation conflict (removes artificial brightness >= 65% exemption)
  const severeScintConflict = scint >= METHOD_B_V2_FROZEN_THRESHOLDS.scintillationConflictThreshold;

  if (pitchMarkerMismatch || vectorNormMismatch || rxDeficitConflict || severeScintConflict) {
    const conflictCause = rxDeficitConflict
      ? `Observed brightness (${brightness.toFixed(1)}%) conflicts with depressed Rx power (${rxPower.toFixed(2)} dBm; unexplained link deficit +${rxDeficitDb.toFixed(2)} dB).`
      : pitchMarkerMismatch
        ? `1D pitch marker (${markerObs.toFixed(1)} µrad) diverges from pitch error (${frame.pitchErrUrad.toFixed(1)} µrad; |Δ|=${pitchMarkerDiff.toFixed(1)} µrad).`
        : vectorNormMismatch
          ? `Reported 2D offset (${totalErr.toFixed(1)} µrad) contradicts component norm (${expectedNorm.toFixed(1)} µrad).`
          : `Elevated atmospheric scintillation (σ_I²=${scint.toFixed(3)}) degrades centroid reliability independently of brightness.`;

    return {
      timestampSec,
      decisionState: 'INSPECT',
      evidenceState: 'Conflicting observations',
      evidenceExplanation: `${conflictCause} Manual or secondary inspection is required before steering actuation.`,
      recommendationTitle: 'Inspect Telemetry — Conflicting Observable Signals',
      reason: conflictCause,
      supportingObservations: [
        `Relative brightness: ${brightness.toFixed(1)}%`,
        `Pitch marker vs Pitch axis: ${markerObs.toFixed(1)} vs ${frame.pitchErrUrad.toFixed(1)} µrad`,
        `Observable Rx deficit: ${rxDeficitDb >= 0 ? '+' : ''}${rxDeficitDb.toFixed(2)} dB (${rxPower.toFixed(2)} dBm)`,
        `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad · σ_I² ${scint.toFixed(3)}`,
      ],
      missingInformation: ['Independent channel verification', ...missingInformation],
      dataValidity: 'DEGRADED (LOW MARGIN)',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      rulesTrace: [
        {
          label: 'Observable Signal Consistency',
          observation: conflictCause,
          threshold: `Rx deficit < ${METHOD_B_V2_FROZEN_THRESHOLDS.rxDeficitConflictDb} dB, |marker-pitch| < ${METHOD_B_V2_FROZEN_THRESHOLDS.pitchMarkerConsistencyToleranceUrad} µrad, σ_I² < ${METHOD_B_V2_FROZEN_THRESHOLDS.scintillationConflictThreshold}`,
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Experimental v2 synthetic rule output only. Conflicting observable signals trigger inspection rather than blind actuation.',
    };
  }

  // 4. Low capture floor / invalid telemetry -> INSPECT
  if (!frame.dataValid || brightness < METHOD_B_V2_FROZEN_THRESHOLDS.captureFloorBrightnessPct) {
    const belowFloor = brightness < METHOD_B_V2_FROZEN_THRESHOLDS.captureFloorBrightnessPct;
    const reason = belowFloor
      ? `Relative brightness (${brightness.toFixed(1)}%) dropped below the ${METHOD_B_V2_FROZEN_THRESHOLDS.captureFloorBrightnessPct.toFixed(1)}% detector capture floor (Rx ${rxPower.toFixed(2)} dBm). Recommending inspection.`
      : `Frame dataValid flag is INVALID (Rx power ${rxPower.toFixed(2)} dBm) despite ${brightness.toFixed(1)}% brightness. Recommending inspection.`;

    return {
      timestampSec,
      decisionState: 'INSPECT',
      evidenceState: 'Limited evidence',
      evidenceExplanation:
        'Signal margin is below the linear detector capture floor or frame validity failed, preventing reliable steering guidance.',
      recommendationTitle: 'Inspect Alignment — Signal Near Capture Floor',
      reason,
      supportingObservations: [
        `Relative brightness: ${brightness.toFixed(1)}%`,
        `Est. Rx power: ${rxPower.toFixed(2)} dBm`,
        `Frame dataValid flag: ${frame.dataValid ? 'VALID' : 'INVALID'}`,
      ],
      missingInformation: ['High-SNR observation above capture floor', ...missingInformation],
      dataValidity: 'DEGRADED (LOW MARGIN)',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      rulesTrace: [
        {
          label: 'Capture Floor & Frame Validity',
          observation: `${brightness.toFixed(1)}% / ${frame.dataValid ? 'VALID' : 'INVALID'}`,
          threshold: `>= ${METHOD_B_V2_FROZEN_THRESHOLDS.captureFloorBrightnessPct.toFixed(1)}% and VALID`,
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Experimental v2 synthetic rule output only. Not a verified hardware recovery metric.',
    };
  }

  // 5. Observable low-margin gate: prevents blind actuation during severely attenuated or partially occluded links
  const limitedMargin =
    brightness < METHOD_B_V2_FROZEN_THRESHOLDS.lowBrightnessVerifyFloorPct ||
    scint >= METHOD_B_V2_FROZEN_THRESHOLDS.scintillationLimitedThreshold;

  if (limitedMargin) {
    const trimPitch =
      totalErr >= METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad
        ? Math.round(-frame.pitchErrUrad * METHOD_B_V2_FROZEN_THRESHOLDS.proportionalGain * 10) / 10
        : 0;
    const trimYaw =
      totalErr >= METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad
        ? Math.round(-frame.yawErrUrad * METHOD_B_V2_FROZEN_THRESHOLDS.proportionalGain * 10) / 10
        : 0;

    return {
      timestampSec,
      decisionState: 'VERIFY',
      evidenceState: 'Limited evidence',
      evidenceExplanation: `Signal margin is reduced (${brightness.toFixed(1)}% brightness, σ_I²=${scint.toFixed(3)}); unflagged partial occlusion cannot be excluded from single-frame intensity alone.`,
      recommendationTitle: 'Verify Channel Continuity Before Acting',
      reason: `Observable margin (brightness ${brightness.toFixed(1)}% < ${METHOD_B_V2_FROZEN_THRESHOLDS.lowBrightnessVerifyFloorPct.toFixed(1)}% or σ_I²=${scint.toFixed(3)}) is insufficient to rule out partial aperture obstruction; abstaining (${totalErr.toFixed(1)} µrad observed offset) rather than blindly actuating.`,
      supportingObservations: [
        `Relative brightness: ${brightness.toFixed(1)}%`,
        `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad`,
        `Observable Rx deficit: ${rxDeficitDb >= 0 ? '+' : ''}${rxDeficitDb.toFixed(2)} dB`,
      ],
      missingInformation,
      dataValidity: 'DEGRADED (LOW MARGIN)',
      pitchTrimUrad: trimPitch,
      yawTrimUrad: trimYaw,
      proposedResidualUrad: Math.round(totalErr * 0.85 * 10) / 10,
      rulesTrace: [
        {
          label: 'Observable Signal Margin Gate',
          observation: `${brightness.toFixed(1)}% / σ_I² ${scint.toFixed(3)}`,
          threshold: `>= ${METHOD_B_V2_FROZEN_THRESHOLDS.lowBrightnessVerifyFloorPct.toFixed(1)}% and σ_I² < ${METHOD_B_V2_FROZEN_THRESHOLDS.scintillationLimitedThreshold}`,
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Experimental v2 synthetic rule output only. Verifying channel continuity prevents unsafe trim on partially occluded paths.',
    };
  }

  // 6. Sufficient evidence & consistent signals: decide geometrically on pitch/yaw 2D error
  if (totalErr >= METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad) {
    const trimPitch =
      Math.round(-frame.pitchErrUrad * METHOD_B_V2_FROZEN_THRESHOLDS.proportionalGain * 10) / 10;
    const trimYaw =
      Math.round(-frame.yawErrUrad * METHOD_B_V2_FROZEN_THRESHOLDS.proportionalGain * 10) / 10;
    const proposedResidual = Math.round(totalErr * 0.12 * 10) / 10;

    return {
      timestampSec,
      decisionState: 'CORRECTION SUGGESTED',
      evidenceState: 'Sufficient evidence',
      evidenceExplanation: `All observable channels are mutually consistent (|marker-pitch|=${pitchMarkerDiff.toFixed(1)} µrad, Rx deficit ${rxDeficitDb >= 0 ? '+' : ''}${rxDeficitDb.toFixed(2)} dB) above the ${METHOD_B_V2_FROZEN_THRESHOLDS.lowBrightnessVerifyFloorPct.toFixed(1)}% margin floor.`,
      recommendationTitle: `Correction Suggested (${trimPitch >= 0 ? '+' : ''}${trimPitch} µrad Pitch, ${trimYaw >= 0 ? '+' : ''}${trimYaw} µrad Yaw)`,
      reason: `Total 2D angular offset (${totalErr.toFixed(1)} µrad) exceeds the ${METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad.toFixed(1)} µrad nominal optical axis band with pitch-marker and link-budget consistency verified.`,
      supportingObservations: [
        `Pitch marker / Pitch axis: ${markerObs.toFixed(1)} / ${frame.pitchErrUrad.toFixed(1)} µrad`,
        `Yaw axis / Total |Δθ|: ${frame.yawErrUrad.toFixed(1)} / ${totalErr.toFixed(1)} µrad`,
        `Observable Rx deficit: ${rxDeficitDb >= 0 ? '+' : ''}${rxDeficitDb.toFixed(2)} dB (${brightness.toFixed(1)}% brightness)`,
      ],
      missingInformation,
      dataValidity: 'VALID (SYNTHETIC)',
      pitchTrimUrad: trimPitch,
      yawTrimUrad: trimYaw,
      proposedResidualUrad: proposedResidual,
      rulesTrace: [
        {
          label: '2D Angular Offset Band',
          observation: `${totalErr.toFixed(1)} µrad`,
          threshold: `< ${METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad.toFixed(1)} µrad nominal band`,
          provenance: 'simulated-input',
        },
        {
          label: 'QPD Geometry Context (Derived)',
          observation: `±${project.qpdRadiusUm} µm (${frame.qpdOffsetXUm.toFixed(1)}, ${frame.qpdOffsetYUm.toFixed(1)})`,
          threshold: 'Derived from angular components (not independent evidence)',
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Experimental v2 synthetic rule output only. Not verified against physical optical hardware.',
    };
  }

  // 7. Nominal steady aligned pose -> HOLD
  return {
    timestampSec,
    decisionState: 'HOLD',
    evidenceState: 'Sufficient evidence',
    evidenceExplanation: `Observable angular offset (${totalErr.toFixed(1)} µrad) is within nominal tolerance with consistent Rx margin (${rxDeficitDb >= 0 ? '+' : ''}${rxDeficitDb.toFixed(2)} dB) and ${brightness.toFixed(1)}% brightness.`,
    recommendationTitle: 'Hold Current Optical Pose (Nominal Lock)',
    reason: `Angular offset (${totalErr.toFixed(1)} µrad) stays within the ${METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad.toFixed(1)} µrad band with sufficient signal margin (${brightness.toFixed(1)}%).`,
    supportingObservations: [
      `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad (< 35.0 µrad)`,
      `Relative brightness: ${brightness.toFixed(1)}% (>= 45.0%)`,
      `Observable Rx deficit: ${rxDeficitDb >= 0 ? '+' : ''}${rxDeficitDb.toFixed(2)} dB`,
    ],
    missingInformation,
    dataValidity: 'VALID (SYNTHETIC)',
    pitchTrimUrad: 0,
    yawTrimUrad: 0,
    proposedResidualUrad: Math.round(totalErr * 0.85 * 10) / 10,
    rulesTrace: [
      {
        label: '2D Pointing Alignment',
        observation: `${totalErr.toFixed(1)} µrad`,
        threshold: `< ${METHOD_B_V2_FROZEN_THRESHOLDS.nominalAngularBandUrad.toFixed(1)} µrad nominal band`,
        provenance: 'simulated-input',
      },
      {
        label: 'Signal Margin & Consistency',
        observation: `${brightness.toFixed(1)}% / ΔRx ${rxDeficitDb.toFixed(2)} dB`,
        threshold: `>= ${METHOD_B_V2_FROZEN_THRESHOLDS.lowBrightnessVerifyFloorPct.toFixed(1)}% and ΔRx < ${METHOD_B_V2_FROZEN_THRESHOLDS.rxDeficitConflictDb} dB`,
        provenance: 'simulated-input',
      },
    ],
    disclaimer:
      'Experimental v2 synthetic rule output only. No physical actuator is driven.',
  };
}
