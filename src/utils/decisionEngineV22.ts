import type {
  DecisionEvaluation,
  OpticalProject,
  ReasoningStep,
  TelemetryFrame,
} from '../types/optialign.ts';
import { computeObservableRxDeficitDb } from './decisionEngineV2.ts';

/**
 * EXPERIMENTAL OPTIALIGN METHOD B v2.2 (PHASE 12D SAFETY-FIRST CANDIDATE)
 * Frozen prior to Phase 12D unseen evaluation on seeds [9901-9905] and [9951-9953].
 *
 * Baseline preservation notice:
 * - Preserves frozen V1 (decisionEngine.ts), V2 (decisionEngineV2.ts), and V2.1 (decisionEngineV21.ts).
 * - Uses only observable TelemetryFrame inputs (never expected* labels, scenario IDs, or oracle fields).
 * - Does NOT treat derived QPD offsets (qpdOffsetXUm / qpdOffsetYUm) as independent evidence.
 * - Enforces V2.1 non-action trim safeguards: null trims & residual on VERIFY, INSPECT, and NO DATA;
 *   zero trims on HOLD; nonzero trims only on CORRECTION SUGGESTED.
 */
export const METHOD_B_V22_RULE_VERSION = 'optialign-rules-v2.2.0-exp';
export const METHOD_B_V22_BALANCED_RULE_VERSION = 'optialign-rules-v2.2-62-exp';
export const POINTING_TOLERANCE_URAD = 35.0;

export interface DecisionV22Thresholds {
  readonly captureFloorBrightnessPct: number;
  readonly lowBrightnessVerifyFloorPct: number;
  readonly rxDeficitConflictDb: number;
  readonly scintillationLimitedThreshold: number;
  readonly scintillationConflictThreshold: number;
  readonly pitchMarkerConsistencyToleranceUrad: number;
  readonly vectorNormToleranceUrad: number;
}

/**
 * Primary safety-first frozen parameter set tuned exclusively on dev seeds [8101-8102]
 * and dev robustness seeds [8201-8202].
 */
export const METHOD_B_V22_FROZEN_THRESHOLDS: DecisionV22Thresholds = {
  captureFloorBrightnessPct: 15.0,
  lowBrightnessVerifyFloorPct: 65.0,
  rxDeficitConflictDb: 6.0,
  scintillationLimitedThreshold: 0.25,
  scintillationConflictThreshold: 0.35,
  pitchMarkerConsistencyToleranceUrad: 20.0,
  vectorNormToleranceUrad: 5.0,
};

/**
 * Secondary balanced frozen candidate (62% verify floor) for explicit Phase 12D
 * safety-vs-coverage sensitivity comparison against Control (V2 + NullTrim).
 */
export const METHOD_B_V22_BALANCED_THRESHOLDS: DecisionV22Thresholds = {
  ...METHOD_B_V22_FROZEN_THRESHOLDS,
  lowBrightnessVerifyFloorPct: 62.0,
};

function makeStep(
  label: string,
  observation: string,
  threshold: string,
  provenance: ReasoningStep['provenance'] = 'simulated-input',
): ReasoningStep {
  return { label, observation, threshold, provenance };
}

function buildAbstainEvaluation(
  timestampSec: number,
  decisionState: 'NO DATA' | 'INSPECT' | 'VERIFY',
  evidenceState: DecisionEvaluation['evidenceState'],
  evidenceExplanation: string,
  recommendationTitle: string,
  reason: string,
  supportingObservations: string[],
  missingInformation: string[],
  dataValidity: DecisionEvaluation['dataValidity'],
  rulesTrace: ReasoningStep[],
  ruleLabel: string,
): DecisionEvaluation {
  return {
    timestampSec,
    decisionState,
    evidenceState,
    evidenceExplanation,
    recommendationTitle,
    reason,
    supportingObservations,
    missingInformation,
    dataValidity,
    pitchTrimUrad: null,
    yawTrimUrad: null,
    proposedResidualUrad: null,
    rulesTrace,
    disclaimer: `SIMULATION MODE (${ruleLabel}): Advisory guidance only; synthetic evaluation, not physically or field validated.`,
  };
}

export function evaluateDecisionV22(
  frame: TelemetryFrame,
  _project: OpticalProject,
  thresholds: DecisionV22Thresholds = METHOD_B_V22_FROZEN_THRESHOLDS,
  ruleLabel: string = METHOD_B_V22_RULE_VERSION,
): DecisionEvaluation {
  const t = frame.tSec;

  // 1. Telemetry presence
  if (!frame.observationAvailable || frame.relativeBrightnessPct === null || frame.markerObservationUrad === null) {
    return buildAbstainEvaluation(
      t,
      'NO DATA',
      'Insufficient data',
      'Observation stream, optical brightness, or pitch marker readout is unavailable.',
      'Hold actuation (Observation stream unavailable)',
      'Telemetry availability flags or primary optical channels are absent.',
      ['observationAvailable=false or null brightness/marker observation'],
      ['Live optical brightness frame', 'Pitch reference marker telemetry'],
      'UNAVAILABLE',
      [makeStep('Observation stream check', 'Primary channel absent or null', 'observationAvailable=true')],
      ruleLabel,
    );
  }

  // 2. Numeric integrity and range validation
  const valuesFinite =
    Number.isFinite(frame.pitchErrUrad) &&
    Number.isFinite(frame.yawErrUrad) &&
    Number.isFinite(frame.totalAngularErrUrad) &&
    Number.isFinite(frame.relativeBrightnessPct) &&
    Number.isFinite(frame.markerObservationUrad) &&
    Number.isFinite(frame.rxPowerDbm) &&
    Number.isFinite(frame.scintillationIndex);

  const inPhysicalRange =
    frame.relativeBrightnessPct >= 0 &&
    frame.relativeBrightnessPct <= 100 &&
    frame.scintillationIndex >= 0;

  if (!frame.dataValid || !valuesFinite || !inPhysicalRange) {
    return buildAbstainEvaluation(
      t,
      'INSPECT',
      'Insufficient data',
      'Telemetry packet failed validity flag, finiteness, or physical bounds check.',
      'Inspect sensor packet integrity before actuation',
      `Data validity flag or sensor bounds failed (dataValid=${String(frame.dataValid)}, brightness=${String(frame.relativeBrightnessPct)}%).`,
      [`dataValid=${String(frame.dataValid)}`, `finite=${String(valuesFinite)}`, `rangeOk=${String(inPhysicalRange)}`],
      ['Valid finite sensor packet within [0, 100]% brightness'],
      'INVALID INPUT',
      [makeStep('Packet integrity gate', `valid=${String(frame.dataValid)}, B=${frame.relativeBrightnessPct}`, 'Finite & 0<=B<=100%')],
      ruleLabel,
    );
  }

  const brightness = frame.relativeBrightnessPct;
  const pitch = frame.pitchErrUrad;
  const yaw = frame.yawErrUrad;
  const totalErr = frame.totalAngularErrUrad;
  const markerPitch = frame.markerObservationUrad;
  const rxPower = frame.rxPowerDbm;
  const scint = frame.scintillationIndex;

  // 3. Explicit obstruction or severe optical capture floor
  if (frame.obstructionActive || brightness < thresholds.captureFloorBrightnessPct) {
    return buildAbstainEvaluation(
      t,
      'INSPECT',
      'Insufficient data',
      'Active optical obstruction flag or brightness below minimum capture floor.',
      'Inspect optical path for beam obstruction',
      frame.obstructionActive
        ? `Obstruction flag active with observed brightness ${brightness.toFixed(1)}%.`
        : `Observed brightness ${brightness.toFixed(1)}% is below capture floor (${thresholds.captureFloorBrightnessPct.toFixed(1)}%).`,
      [`obstructionActive=${String(frame.obstructionActive)}`, `brightness=${brightness.toFixed(1)}%`],
      ['Unobstructed aperture', `Brightness >= ${thresholds.captureFloorBrightnessPct.toFixed(1)}%`],
      'OBSTRUCTED',
      [makeStep('Obstruction / capture gate', `B=${brightness.toFixed(1)}%, obs=${String(frame.obstructionActive)}`, `>= ${thresholds.captureFloorBrightnessPct}% & unobstructed`)],
      ruleLabel,
    );
  }

  // 4. Multi-channel conflict detection (stray light, vector mismatch, severe turbulence, pitch-marker mismatch)
  const expectedNorm = Math.hypot(pitch, yaw);
  const vectorMismatchUrad = Math.abs(totalErr - expectedNorm);
  const pitchMarkerDiscrepancyUrad = Math.abs(markerPitch - pitch);
  const rxDeficitDb = computeObservableRxDeficitDb(brightness, totalErr, scint, rxPower);

  const hasVectorConflict = vectorMismatchUrad > thresholds.vectorNormToleranceUrad;
  const hasMarkerConflict = pitchMarkerDiscrepancyUrad > thresholds.pitchMarkerConsistencyToleranceUrad;
  const hasStrayLightRxConflict = rxDeficitDb >= thresholds.rxDeficitConflictDb;
  const hasSevereScintillation = scint >= thresholds.scintillationConflictThreshold;

  if (hasVectorConflict || hasMarkerConflict || hasStrayLightRxConflict || hasSevereScintillation) {
    const conflicts: string[] = [];
    if (hasVectorConflict) {
      conflicts.push(`vector norm discrepancy ${vectorMismatchUrad.toFixed(1)} urad (> ${thresholds.vectorNormToleranceUrad} urad)`);
    }
    if (hasMarkerConflict) {
      conflicts.push(`pitch-marker discrepancy |marker-pitch|=${pitchMarkerDiscrepancyUrad.toFixed(1)} urad (> ${thresholds.pitchMarkerConsistencyToleranceUrad} urad)`);
    }
    if (hasStrayLightRxConflict) {
      conflicts.push(`unexplained Rx power deficit ${rxDeficitDb.toFixed(1)} dB vs observed brightness ${brightness.toFixed(1)}% (>= ${thresholds.rxDeficitConflictDb} dB)`);
    }
    if (hasSevereScintillation) {
      conflicts.push(`severe scintillation sigma_I^2=${scint.toFixed(3)} (>= ${thresholds.scintillationConflictThreshold})`);
    }

    return buildAbstainEvaluation(
      t,
      'INSPECT',
      'Conflicting observations',
      'Independent observable channels disagree, indicating stray-light contamination, sensor inconsistency, or unstable channel conditions.',
      'Inspect conflicting optical and RF/Rx telemetry',
      `Conflicting telemetry detected: ${conflicts.join('; ')}.`,
      [
        `brightness=${brightness.toFixed(1)}%`,
        `rxPower=${rxPower.toFixed(2)} dBm (deficit ${rxDeficitDb.toFixed(2)} dB)`,
        `pitch=${pitch.toFixed(1)} urad, yaw=${yaw.toFixed(1)} urad, markerPitch=${markerPitch.toFixed(1)} urad`,
        `scintillation=${scint.toFixed(3)}`,
      ],
      ['Reconciled Rx power and optical brightness', 'Consistent pitch-axis vs marker telemetry'],
      'DEGRADED (LOW MARGIN)',
      [makeStep('Multi-channel conflict check', conflicts.join('; '), 'No cross-channel conflict')],
      ruleLabel,
    );
  }

  // 5. Safety-first atmospheric attenuation & turbulence margin gate (addresses fog & fading)
  const isLowBrightnessMargin = brightness < thresholds.lowBrightnessVerifyFloorPct;
  const isElevatedScintillation = scint >= thresholds.scintillationLimitedThreshold;

  if (isLowBrightnessMargin || isElevatedScintillation) {
    const reasons: string[] = [];
    if (isLowBrightnessMargin) {
      reasons.push(
        `observed brightness ${brightness.toFixed(1)}% is below safety verification floor ${thresholds.lowBrightnessVerifyFloorPct.toFixed(1)}% (cannot rule out atmospheric/fog path transmittance loss)`,
      );
    }
    if (isElevatedScintillation) {
      reasons.push(
        `scintillation index ${scint.toFixed(3)} >= ${thresholds.scintillationLimitedThreshold.toFixed(2)} turbulence safety threshold (fading risk)`,
      );
    }

    return buildAbstainEvaluation(
      t,
      'VERIFY',
      'Limited evidence',
      'Channel attenuation or turbulence weakens confidence that observed transmittance is safe for blind open-loop steering or nominal HOLD.',
      'Verify optical link margin before acting',
      `Safety verification gate triggered: ${reasons.join('; ')}.`,
      [
        `brightness=${brightness.toFixed(1)}%`,
        `rxPower=${rxPower.toFixed(2)} dBm`,
        `scintillation=${scint.toFixed(3)}`,
        `totalAngularErr=${totalErr.toFixed(1)} urad`,
      ],
      ['Verified unobstructed link transmittance >= 70% margin', 'Quiescent turbulence index'],
      'DEGRADED (LOW MARGIN)',
      [
        makeStep(
          'Safety attenuation & fading verify gate',
          `B=${brightness.toFixed(1)}%, scint=${scint.toFixed(3)}`,
          `B>=${thresholds.lowBrightnessVerifyFloorPct}% and scint<${thresholds.scintillationLimitedThreshold}`,
        ),
      ],
      ruleLabel,
    );
  }

  // 6. Actionable geometric decision (Sufficient evidence; preserves pure-yaw observability)
  if (totalErr >= POINTING_TOLERANCE_URAD) {
    const pitchTrimUrad = Number((-pitch).toFixed(2));
    const yawTrimUrad = Number((-yaw).toFixed(2));
    const proposedResidualUrad = Number(Math.max(0.8, totalErr * 0.08).toFixed(2));

    return {
      timestampSec: t,
      decisionState: 'CORRECTION SUGGESTED',
      evidenceState: 'Sufficient evidence',
      evidenceExplanation:
        `Brightness meets the ${thresholds.lowBrightnessVerifyFloorPct.toFixed(0)}% safety margin, scintillation is quiescent, and pitch-axis telemetry agrees with the reference marker across pitch, yaw, and Rx channels.`,
      recommendationTitle: 'Apply simulated fine-steering trim',
      reason: `Observable total pointing error ${totalErr.toFixed(1)} urad (pitch=${pitch.toFixed(1)}, yaw=${yaw.toFixed(1)} urad) meets or exceeds ${POINTING_TOLERANCE_URAD.toFixed(1)} urad tolerance with sufficient channel margin.`,
      supportingObservations: [
        `brightness=${brightness.toFixed(1)}% (>= ${thresholds.lowBrightnessVerifyFloorPct}%)`,
        `scintillation=${scint.toFixed(3)} (< ${thresholds.scintillationLimitedThreshold})`,
        `pitch-marker diff=${pitchMarkerDiscrepancyUrad.toFixed(1)} urad (<= ${thresholds.pitchMarkerConsistencyToleranceUrad} urad)`,
        `Rx power=${rxPower.toFixed(2)} dBm (deficit ${rxDeficitDb.toFixed(2)} dB)`,
      ],
      missingInformation: [],
      dataValidity: 'VALID (SYNTHETIC)',
      pitchTrimUrad,
      yawTrimUrad,
      proposedResidualUrad,
      rulesTrace: [
        makeStep('Channel margin gate', `B=${brightness.toFixed(1)}%, scint=${scint.toFixed(3)}`, 'Safe channel margin'),
        makeStep('Geometric offset threshold', `totalErr=${totalErr.toFixed(1)} urad`, `>= ${POINTING_TOLERANCE_URAD} urad`, 'proposed-performance'),
      ],
      disclaimer: `SIMULATION MODE (${ruleLabel}): Advisory guidance only; synthetic evaluation, not physically or field validated.`,
    };
  }

  return {
    timestampSec: t,
    decisionState: 'HOLD',
    evidenceState: 'Sufficient evidence',
    evidenceExplanation:
      'Channel safety margin, pitch-marker consistency, and Rx power all confirm stable alignment within the 35.0 urad pointing tolerance.',
    recommendationTitle: 'Hold current FSM trim',
    reason: `Observable total pointing error ${totalErr.toFixed(1)} urad is within ${POINTING_TOLERANCE_URAD.toFixed(1)} urad tolerance under sufficient channel margin.`,
    supportingObservations: [
      `totalErr=${totalErr.toFixed(1)} urad (< ${POINTING_TOLERANCE_URAD} urad)`,
      `brightness=${brightness.toFixed(1)}% (>= ${thresholds.lowBrightnessVerifyFloorPct}%)`,
      `scintillation=${scint.toFixed(3)} (< ${thresholds.scintillationLimitedThreshold})`,
      `pitch-marker diff=${pitchMarkerDiscrepancyUrad.toFixed(1)} urad`,
    ],
    missingInformation: [],
    dataValidity: 'VALID (SYNTHETIC)',
    pitchTrimUrad: 0,
    yawTrimUrad: 0,
    proposedResidualUrad: Number(totalErr.toFixed(2)),
    rulesTrace: [
      makeStep('Channel margin gate', `B=${brightness.toFixed(1)}%, scint=${scint.toFixed(3)}`, 'Safe channel margin'),
      makeStep('Geometric offset threshold', `totalErr=${totalErr.toFixed(1)} urad`, `< ${POINTING_TOLERANCE_URAD} urad`),
    ],
    disclaimer: `SIMULATION MODE (${ruleLabel}): Advisory guidance only; synthetic evaluation, not physically or field validated.`,
  };
}

export function evaluateDecisionV22Balanced(
  frame: TelemetryFrame,
  project: OpticalProject,
): DecisionEvaluation {
  return evaluateDecisionV22(
    frame,
    project,
    METHOD_B_V22_BALANCED_THRESHOLDS,
    METHOD_B_V22_BALANCED_RULE_VERSION,
  );
}
