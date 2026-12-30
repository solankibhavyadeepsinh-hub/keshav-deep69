import type {
  DecisionEvaluation,
  DecisionState,
  EvidenceState,
  OpticalProject,
  TelemetryFrame,
} from '../types/optialign.ts';

function isFiniteNumber(v: number | null | undefined): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Pure, deterministic, label-blind decision intelligence evaluator.
 * Accepts ONLY synthetic frame observations and optical geometry—never scenario labels
 * or expected answers—guaranteeing strict isolation for Blind Judge Mode.
 */
export function evaluateDecision(
  frame: TelemetryFrame,
  project: OpticalProject,
): DecisionEvaluation {
  const timestampSec = isFiniteNumber(frame.tSec) ? frame.tSec : 0;

  const missingInformation: string[] = [
    'Physical bench hardware telemetry (simulation mode only)',
  ];

  // 1. Validate observation availability & numeric integrity (Invalid inputs / Missing data)
  const hasInvalidNumbers =
    !isFiniteNumber(frame.pitchErrUrad) ||
    !isFiniteNumber(frame.yawErrUrad) ||
    !isFiniteNumber(frame.totalAngularErrUrad) ||
    !isFiniteNumber(frame.rxPowerDbm) ||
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
        'One or more synthetic observation fields contain invalid or out-of-bounds values, preventing safe rule evaluation.',
      recommendationTitle: 'Do Not Act — Invalid Observation Input',
      reason:
        'Input validation rejected non-finite or out-of-range synthetic telemetry. Holding advisory output until valid observations resume.',
      supportingObservations: [`Timestamp: ${timestampSec.toFixed(1)} s`],
      missingInformation: [
        'Valid bounded brightness (0–100%) and finite angular observations',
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
          threshold: 'Finite values within 0–100% brightness',
          provenance: 'unavailable',
        },
      ],
      disclaimer:
        'Educational synthetic rule output only. Not verified against physical optical hardware.',
    };
  }

  if (
    !frame.observationAvailable ||
    frame.relativeBrightnessPct === null ||
    frame.markerObservationUrad === null
  ) {
    // Distinguish explicit channel obstruction vs missing telemetry stream
    if (frame.obstructionActive) {
      return {
        timestampSec,
        decisionState: 'INSPECT',
        evidenceState: 'Insufficient data',
        evidenceExplanation:
          'Simulated optical obstruction interrupts the channel path, blocking marker observation and reducing received brightness to 0%.',
        recommendationTitle: 'Inspect Channel Path — Simulated Obstruction',
        reason:
          'Channel continuity is blocked at the mid-span plane. Steering actuation is suspended until the obstruction clears.',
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
          {
            label: 'Marker Observation',
            observation: 'UNAVAILABLE (Obstructed)',
            threshold: 'Continuous spot tracking',
            provenance: 'unavailable',
          },
        ],
        disclaimer:
          'Educational synthetic rule output only. Physical shutter interlocks are not connected.',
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
        'Synthetic observation availability is false. OptiAlign refuses to extrapolate or fabricate unmeasured pointing coordinates.',
      supportingObservations: [`Timestamp: ${timestampSec.toFixed(1)} s`, 'Observation stream: UNAVAILABLE'],
      missingInformation: [
        'Relative brightness (%)',
        'Marker observation (µrad)',
        'QPD focal spot centroid (µm)',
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
        'Educational synthetic rule output only. Missing observations are never interpolated as measured truth.',
    };
  }

  const brightness = frame.relativeBrightnessPct;
  const markerObs = frame.markerObservationUrad;
  const totalErr = frame.totalAngularErrUrad;
  const scint = frame.scintillationIndex;

  // 2. Check for conflicting observations (e.g., high brightness yet severe Rx power / scintillation conflict,
  // or small 1D marker readout alongside large 2D total angular offset)
  const powerMismatch = brightness >= 75 && frame.rxPowerDbm <= -31.0 && totalErr < 150;
  const axisMismatch = Math.abs(markerObs) < 20 && totalErr >= 85;
  const severeScintConflict = scint >= 0.35 && brightness >= 65;

  if (powerMismatch || axisMismatch || severeScintConflict) {
    const conflictCause = powerMismatch
      ? `High source brightness (${brightness.toFixed(1)}%) conflicts with depressed synthetic Rx power (${frame.rxPowerDbm.toFixed(2)} dBm).`
      : axisMismatch
        ? `Pitch marker observation (${markerObs.toFixed(1)} µrad) appears centered while 2D total offset is ${totalErr.toFixed(1)} µrad (orthogonal yaw drift).`
        : `Elevated atmospheric scintillation (${scint.toFixed(3)}) introduces conflicting transient readings despite ${brightness.toFixed(1)}% brightness.`;

    return {
      timestampSec,
      decisionState: 'INSPECT',
      evidenceState: 'Conflicting observations',
      evidenceExplanation: `${conflictCause} Manual or secondary inspection is recommended before applying automated trim.`,
      recommendationTitle: 'Inspect Telemetry — Conflicting Observations',
      reason: conflictCause,
      supportingObservations: [
        `Relative brightness: ${brightness.toFixed(1)}%`,
        `Marker observation: ${markerObs >= 0 ? '+' : ''}${markerObs.toFixed(1)} µrad`,
        `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad`,
        `Est. Rx power: ${frame.rxPowerDbm.toFixed(2)} dBm · σ_I² ${scint.toFixed(3)}`,
      ],
      missingInformation: [
        'Independent secondary sensor confirmation',
        ...missingInformation,
      ],
      dataValidity: 'DEGRADED (LOW MARGIN)',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      rulesTrace: [
        {
          label: 'Cross-Signal Consistency',
          observation: conflictCause,
          threshold: 'Consistent brightness, Rx power, and 2D centroid',
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Educational synthetic rule output only. Conflicting synthetic signals trigger inspection rather than blind actuation.',
    };
  }

  // 3. Low signal capture floor -> INSPECT with Limited evidence
  if (!frame.dataValid || brightness < 15) {
    const brightnessBelowFloor = brightness < 15;
    const dataInvalidFlag = !frame.dataValid;
    const rxFloorPassed = frame.rxPowerDbm > -38.5;

    let reason: string;
    if (brightnessBelowFloor && !dataInvalidFlag) {
      reason = `Relative brightness (${brightness.toFixed(1)}%) dropped below the 15.0% detector capture floor while synthetic Rx power (${frame.rxPowerDbm.toFixed(2)} dBm > -38.5 dBm) and dataValid remained within bounds. Recommending inspection rather than verification or steering actuation.`;
    } else if (!brightnessBelowFloor && dataInvalidFlag) {
      reason = `Synthetic telemetry validity failed (dataValid=false; Rx power ${frame.rxPowerDbm.toFixed(2)} dBm) while relative brightness remained ${brightness.toFixed(1)}% (>= 15.0% floor). Recommending inspection before any actuation.`;
    } else {
      reason = `Both relative brightness (${brightness.toFixed(1)}% < 15.0% floor) and frame validity (dataValid=false; Rx power ${frame.rxPowerDbm.toFixed(2)} dBm) failed fine-tracking thresholds. Recommending inspection.`;
    }

    return {
      timestampSec,
      decisionState: 'INSPECT',
      evidenceState: 'Limited evidence',
      evidenceExplanation:
        'Signal margin is near or below the linear detector capture floor, reducing confidence in fine centroid estimates.',
      recommendationTitle: 'Inspect Alignment — Signal Near Capture Floor',
      reason,
      supportingObservations: [
        `Relative brightness: ${brightness.toFixed(1)}% (${brightnessBelowFloor ? '< 15.0% floor — FAILED' : '>= 15.0% floor — PASSED'})`,
        `Est. Rx power: ${frame.rxPowerDbm.toFixed(2)} dBm (${rxFloorPassed ? '> -38.5 dBm — PASSED' : '<= -38.5 dBm — FAILED'})`,
        `Frame dataValid flag: ${frame.dataValid ? 'VALID — PASSED' : 'INVALID — FAILED'}`,
      ],
      missingInformation: ['High-SNR QPD centroid above capture floor', ...missingInformation],
      dataValidity: 'DEGRADED (LOW MARGIN)',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      rulesTrace: [
        {
          label: 'Brightness Capture Floor',
          observation: `${brightness.toFixed(1)}% (${brightnessBelowFloor ? 'FAILED' : 'PASSED'})`,
          threshold: '>= 15.0%',
          provenance: 'simulated-input',
        },
        {
          label: 'Rx Power & Frame Validity',
          observation: `${frame.rxPowerDbm.toFixed(2)} dBm / ${frame.dataValid ? 'VALID' : 'INVALID'} (${!dataInvalidFlag ? 'PASSED' : 'FAILED'})`,
          threshold: '> -38.5 dBm and VALID',
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Educational synthetic rule output only. Not a verified hardware recovery metric.',
    };
  }

  // 4. Evaluate evidence quality for nominal vs reduced brightness
  const evidenceState: EvidenceState =
    brightness < 55 || scint >= 0.25 ? 'Limited evidence' : 'Sufficient evidence';

  const evidenceExplanation =
    evidenceState === 'Limited evidence'
      ? `Observations are present, but reduced synthetic brightness (${brightness.toFixed(1)}%) narrows signal-to-noise margin.`
      : `All required synthetic channels are available, internally consistent, and well above the detector capture floor (${brightness.toFixed(1)}% brightness).`;

  // 5. Pointing offset exceeds nominal 35 urad band -> CORRECTION SUGGESTED
  if (totalErr >= 35) {
    const trimPitch = Math.round(-frame.pitchErrUrad * 0.92 * 10) / 10;
    const trimYaw = Math.round(-frame.yawErrUrad * 0.92 * 10) / 10;
    const proposedResidual = Math.round(totalErr * 0.12 * 10) / 10;

    const decisionState: DecisionState =
      evidenceState === 'Limited evidence' && totalErr < 65 ? 'VERIFY' : 'CORRECTION SUGGESTED';

    return {
      timestampSec,
      decisionState,
      evidenceState,
      evidenceExplanation,
      recommendationTitle:
        decisionState === 'VERIFY'
          ? `Verify Signal Before Trim (${trimPitch >= 0 ? '+' : ''}${trimPitch} µrad Pitch)`
          : `Correction Suggested (${trimPitch >= 0 ? '+' : ''}${trimPitch} µrad Pitch, ${trimYaw >= 0 ? '+' : ''}${trimYaw} µrad Yaw)`,
      reason:
        decisionState === 'VERIFY'
          ? `Moderate offset (${totalErr.toFixed(1)} µrad) observed under reduced brightness (${brightness.toFixed(1)}%). Verify brightness stability before committing step trim.`
          : `Total angular offset (${totalErr.toFixed(1)} µrad) exceeds the 35.0 µrad nominal optical axis band. Proportional 92% counter-steering trim is suggested.`,
      supportingObservations: [
        `Marker observation: ${markerObs >= 0 ? '+' : ''}${markerObs.toFixed(1)} µrad`,
        `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad (> 35.0 µrad)`,
        `QPD centroid: (${frame.qpdOffsetXUm.toFixed(1)}, ${frame.qpdOffsetYUm.toFixed(1)}) µm`,
        `Relative brightness: ${brightness.toFixed(1)}%`,
      ],
      missingInformation,
      dataValidity: evidenceState === 'Limited evidence' ? 'DEGRADED (LOW MARGIN)' : 'VALID (SYNTHETIC)',
      pitchTrimUrad: trimPitch,
      yawTrimUrad: trimYaw,
      proposedResidualUrad: proposedResidual,
      rulesTrace: [
        {
          label: 'Angular Offset Band',
          observation: `${totalErr.toFixed(1)} µrad`,
          threshold: '< 35.0 µrad nominal band',
          provenance: 'simulated-input',
        },
        {
          label: 'QPD Linear Range',
          observation: `±${project.qpdRadiusUm} µm (${frame.qpdOffsetXUm.toFixed(1)}, ${frame.qpdOffsetYUm.toFixed(1)})`,
          threshold: 'Inside detector aperture',
          provenance: 'simulated-input',
        },
        {
          label: 'Proposed Residual (Unverified)',
          observation: `~${proposedResidual.toFixed(1)} µrad`,
          threshold: 'Analytical estimate only',
          provenance: 'proposed-performance',
        },
      ],
      disclaimer:
        'Proposed correction reflects deterministic synthetic rules, not verified physical recovery.',
    };
  }

  // 6. Inside 35 urad band, but reduced brightness -> VERIFY
  if (brightness < 55) {
    return {
      timestampSec,
      decisionState: 'VERIFY',
      evidenceState: 'Limited evidence',
      evidenceExplanation,
      recommendationTitle: 'Verify Link Margin — Reduced Synthetic Brightness',
      reason: `Angular offset (${totalErr.toFixed(1)} µrad) stays inside the 35.0 µrad band, but reduced brightness (${brightness.toFixed(1)}%) leaves narrow operating margin.`,
      supportingObservations: [
        `Relative brightness: ${brightness.toFixed(1)}% (< 55% margin)`,
        `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad (< 35.0 µrad)`,
        `Marker observation: ${markerObs >= 0 ? '+' : ''}${markerObs.toFixed(1)} µrad`,
      ],
      missingInformation,
      dataValidity: 'DEGRADED (LOW MARGIN)',
      pitchTrimUrad: 0,
      yawTrimUrad: 0,
      proposedResidualUrad: Math.round(totalErr * 0.85 * 10) / 10,
      rulesTrace: [
        {
          label: 'Pointing Alignment',
          observation: `${totalErr.toFixed(1)} µrad`,
          threshold: '< 35.0 µrad nominal band',
          provenance: 'simulated-input',
        },
        {
          label: 'Source Brightness Margin',
          observation: `${brightness.toFixed(1)}%`,
          threshold: '>= 55.0% nominal margin',
          provenance: 'simulated-input',
        },
      ],
      disclaimer:
        'Educational synthetic rule output only. Verify source attenuation before altering alignment.',
    };
  }

  // 7. Nominal steady aligned observation -> HOLD
  return {
    timestampSec,
    decisionState: 'HOLD',
    evidenceState: 'Sufficient evidence',
    evidenceExplanation,
    recommendationTitle: 'Hold Current Optical Pose (Nominal Lock)',
    reason: `Angular offset (${totalErr.toFixed(1)} µrad) is well inside the 35.0 µrad nominal tolerance with ${brightness.toFixed(1)}% brightness.`,
    supportingObservations: [
      `Total 2D offset |Δθ|: ${totalErr.toFixed(1)} µrad (< 35.0 µrad)`,
      `Relative brightness: ${brightness.toFixed(1)}% (>= 55%)`,
      `QPD centroid: (${frame.qpdOffsetXUm.toFixed(1)}, ${frame.qpdOffsetYUm.toFixed(1)}) µm`,
    ],
    missingInformation,
    dataValidity: 'VALID (SYNTHETIC)',
    pitchTrimUrad: 0,
    yawTrimUrad: 0,
    proposedResidualUrad: Math.round(totalErr * 0.85 * 10) / 10,
    rulesTrace: [
      {
        label: 'Pointing Alignment',
        observation: `${totalErr.toFixed(1)} µrad`,
        threshold: '< 35.0 µrad nominal band',
        provenance: 'simulated-input',
      },
      {
        label: 'Brightness Margin',
        observation: `${brightness.toFixed(1)}%`,
        threshold: '>= 55.0% nominal margin',
        provenance: 'simulated-input',
      },
    ],
    disclaimer:
      'Educational synthetic rule output only. No physical actuator is driven.',
  };
}

export interface DecisionHistoryEntry {
  tSec: number;
  decisionState: DecisionState;
  evidenceState: EvidenceState;
  recommendationTitle: string;
  reason: string;
  brightnessPct: number | null;
  markerObsUrad: number | null;
}

/**
 * Extracts chronological decision transition entries across an experiment's frames
 * so users can inspect previous decisions, compare timestamps, and replay.
 */
export function buildDecisionHistory(
  frames: TelemetryFrame[],
  project: OpticalProject,
): DecisionHistoryEntry[] {
  const entries: DecisionHistoryEntry[] = [];
  let lastState: DecisionState | null = null;
  let lastEvidence: EvidenceState | null = null;

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const evalRes = evaluateDecision(frame, project);
    const isTransition =
      evalRes.decisionState !== lastState || evalRes.evidenceState !== lastEvidence;
    const isMilestone = i === frames.length - 1;

    if (isTransition || isMilestone) {
      entries.push({
        tSec: frame.tSec,
        decisionState: evalRes.decisionState,
        evidenceState: evalRes.evidenceState,
        recommendationTitle: evalRes.recommendationTitle,
        reason: evalRes.reason,
        brightnessPct: frame.relativeBrightnessPct,
        markerObsUrad: frame.markerObservationUrad,
      });
      lastState = evalRes.decisionState;
      lastEvidence = evalRes.evidenceState;
    }
  }

  return entries;
}

/**
 * Applies an isolated single-observation What-If modification to a cloned TelemetryFrame
 * without mutating the original snapshot or experiment.
 */
export function applyWhatIfModification(
  original: TelemetryFrame,
  project: OpticalProject,
  patch: {
    relativeBrightnessPct?: number;
    markerObservationUrad?: number;
    observationAvailable?: boolean;
    obstructionActive?: boolean;
  },
): TelemetryFrame {
  const cloned: TelemetryFrame = { ...original };
  const focalUmPerUrad = project.focalLengthMm * 0.001;

  if (patch.observationAvailable !== undefined) {
    cloned.observationAvailable = patch.observationAvailable;
    if (!patch.observationAvailable) {
      cloned.relativeBrightnessPct = null;
      cloned.markerObservationUrad = null;
      cloned.dataValid = false;
      cloned.trackingState = 'THRESHOLD_EXCEEDED';
      return cloned;
    }
    // Restored availability if previously null
    if (cloned.relativeBrightnessPct === null) {
      cloned.relativeBrightnessPct = original.expectedBrightnessPct;
    }
    if (cloned.markerObservationUrad === null) {
      cloned.markerObservationUrad = original.pitchErrUrad;
    }
  }

  if (patch.obstructionActive !== undefined) {
    cloned.obstructionActive = patch.obstructionActive;
    if (patch.obstructionActive) {
      cloned.relativeBrightnessPct = 0;
      cloned.markerObservationUrad = null;
      cloned.dataValid = false;
      cloned.trackingState = 'THRESHOLD_EXCEEDED';
      return cloned;
    }
    if (cloned.relativeBrightnessPct === 0 || cloned.relativeBrightnessPct === null) {
      cloned.relativeBrightnessPct = original.expectedBrightnessPct;
    }
    if (cloned.markerObservationUrad === null) {
      cloned.markerObservationUrad = original.pitchErrUrad;
    }
  }

  if (patch.relativeBrightnessPct !== undefined && cloned.observationAvailable && !cloned.obstructionActive) {
    cloned.relativeBrightnessPct = Math.max(0, Math.min(100, patch.relativeBrightnessPct));
  }

  if (patch.markerObservationUrad !== undefined && cloned.observationAvailable && !cloned.obstructionActive) {
    cloned.pitchErrUrad = patch.markerObservationUrad;
    cloned.markerObservationUrad = patch.markerObservationUrad;
    cloned.totalAngularErrUrad = Math.round(Math.hypot(cloned.pitchErrUrad, cloned.yawErrUrad) * 10) / 10;
    cloned.qpdOffsetYUm = Math.round(cloned.pitchErrUrad * focalUmPerUrad * 1.4 * 10) / 10;
    cloned.expectedMarkerUrad = patch.markerObservationUrad;
  }

  const effBright = cloned.relativeBrightnessPct ?? 0;
  const brightPenalty = effBright <= 0 ? 24 : 10 * Math.log10(100 / Math.max(5, effBright));
  const pointingLoss = Math.pow(cloned.totalAngularErrUrad / 135, 2) * 3.8;
  const scintLoss = cloned.scintillationIndex * 2.1;
  cloned.rxPowerDbm =
    Math.round(Math.max(-46, Math.min(-17.5, -18.4 - pointingLoss - scintLoss - brightPenalty)) * 100) /
    100;
  cloned.dataValid =
    cloned.observationAvailable && !cloned.obstructionActive && cloned.rxPowerDbm > -38.5 && effBright >= 15;

  if (cloned.obstructionActive || !cloned.observationAvailable || cloned.totalAngularErrUrad >= 180 || cloned.rxPowerDbm <= -31.0) {
    cloned.trackingState = 'THRESHOLD_EXCEEDED';
  } else if (cloned.totalAngularErrUrad >= 95 || effBright < 45) {
    cloned.trackingState = 'DEGRADED';
  } else if (cloned.totalAngularErrUrad >= 35 || effBright < 70) {
    cloned.trackingState = 'TRANSIENT';
  } else {
    cloned.trackingState = 'ALIGNED';
  }

  return cloned;
}
