import type {
  AlignmentRecommendation,
  ExperimentRecord,
  OpticalProject,
  PerturbationProfile,
  ScenarioDefinition,
  ScenarioType,
  SyntheticEvent,
  TelemetryFrame,
  TrackingState,
  ValidationCheck,
} from '../types/optialign.ts';
import {
  DEFAULT_SIMULATION_RULE_VERSION,
} from '../utils/simulationEngineSelector.ts';

export const APP_VERSION = 'v0.8.0-phase8';
export const DEFAULT_DURATION_SEC = 30.0;
export const STEP_SEC = 0.2;

export const SYNTHETIC_PROJECTS: OpticalProject[] = [
  {
    id: 'proj-fso-urban',
    code: 'FSO-BENCH-01',
    name: '1550 nm Urban Roof-to-Roof Link (Synthetic)',
    linkSpanKm: 1.2,
    wavelengthNm: 1550,
    apertureMm: 120,
    qpdRadiusUm: 500,
    focalLengthMm: 250,
    description:
      'Synthetic educational model of a bidirectional 1.2 km horizontal free-space optical link evaluating coarse-to-fine axis alignment.',
  },
  {
    id: 'proj-gimbal-step',
    code: 'FSO-LAB-02',
    name: 'Collimated Bench FSM Step-Response (Synthetic)',
    linkSpanKm: 0.35,
    wavelengthNm: 1550,
    apertureMm: 80,
    qpdRadiusUm: 400,
    focalLengthMm: 200,
    description:
      'Short-span synthetic laboratory bench model isolating mechanical base vibration and thermal mount drift.',
  },
];

export const EDUCATIONAL_SCENARIOS: ScenarioDefinition[] = [
  {
    id: 'stable-observation',
    label: 'Stable observation',
    shortDescription:
      'Collimated reference beam remains centered within nominal tolerance with steady source brightness and continuous synthetic observation.',
    defaults: {
      scenario: 'stable-observation',
      type: 'nominal-hold',
      peakTiltUrad: 24,
      frequencyHz: 0.35,
      turbulenceIndex: 0.1,
      onsetSec: 4.0,
      controlLoopEnabled: true,
      relativeBrightnessPct: 92,
      markerPositionUrad: 0,
      observationAvailable: true,
      simulatedObstruction: false,
      durationSec: 30,
    },
  },
  {
    id: 'reduced-brightness',
    label: 'Reduced brightness',
    shortDescription:
      'Synthetic source attenuation reduces relative brightness across mid-run without geometric misalignment, illustrating signal margin sensitivity.',
    defaults: {
      scenario: 'reduced-brightness',
      type: 'nominal-hold',
      peakTiltUrad: 42,
      frequencyHz: 0.4,
      turbulenceIndex: 0.18,
      onsetSec: 6.0,
      controlLoopEnabled: true,
      relativeBrightnessPct: 38,
      markerPositionUrad: 18,
      observationAvailable: true,
      simulatedObstruction: false,
      durationSec: 30,
    },
  },
  {
    id: 'marker-displacement',
    label: 'Marker displacement',
    shortDescription:
      'Applies a repeatable step displacement to the synthetic optical reference marker at onset, demonstrating centroid offset and proportional trim recovery.',
    defaults: {
      scenario: 'marker-displacement',
      type: 'step-disturbance',
      peakTiltUrad: 220,
      frequencyHz: 0.45,
      turbulenceIndex: 0.2,
      onsetSec: 6.0,
      controlLoopEnabled: true,
      relativeBrightnessPct: 88,
      markerPositionUrad: 165,
      observationAvailable: true,
      simulatedObstruction: false,
      durationSec: 30,
    },
  },
  {
    id: 'temporary-obstruction',
    label: 'Temporary obstruction',
    shortDescription:
      'Simulates a transient beam path blockage window that drops received brightness and suspends valid optical tracking until path clearance.',
    defaults: {
      scenario: 'temporary-obstruction',
      type: 'step-disturbance',
      peakTiltUrad: 95,
      frequencyHz: 0.4,
      turbulenceIndex: 0.16,
      onsetSec: 7.0,
      controlLoopEnabled: true,
      relativeBrightnessPct: 86,
      markerPositionUrad: 25,
      observationAvailable: true,
      simulatedObstruction: true,
      durationSec: 30,
    },
  },
  {
    id: 'missing-observation',
    label: 'Missing observation data',
    shortDescription:
      'Introduces a deterministic observation telemetry dropout interval where brightness and marker readings are explicitly reported unavailable.',
    defaults: {
      scenario: 'missing-observation',
      type: 'turbulence-burst',
      peakTiltUrad: 140,
      frequencyHz: 0.65,
      turbulenceIndex: 0.32,
      onsetSec: 8.0,
      controlLoopEnabled: true,
      relativeBrightnessPct: 82,
      markerPositionUrad: 45,
      observationAvailable: false,
      simulatedObstruction: false,
      durationSec: 30,
    },
  },
];

export function normalizeProfile(raw: Partial<PerturbationProfile>): PerturbationProfile {
  const scenario: ScenarioType = raw.scenario ?? 'marker-displacement';
  const base =
    EDUCATIONAL_SCENARIOS.find((s) => s.id === scenario)?.defaults ??
    EDUCATIONAL_SCENARIOS[2].defaults;
  const normalized: PerturbationProfile = {
    ...base,
    ...raw,
    scenario,
    durationSec: clamp(raw.durationSec ?? base.durationSec, 10, 60),
    relativeBrightnessPct: clamp(raw.relativeBrightnessPct ?? base.relativeBrightnessPct, 0, 100),
    markerPositionUrad: clamp(raw.markerPositionUrad ?? base.markerPositionUrad, -280, 280),
  };
  if (!raw.algorithmVersion) {
    delete normalized.algorithmVersion;
  }
  return normalized;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function generateSyntheticTelemetry(
  rawProfile: Partial<PerturbationProfile>,
  project: OpticalProject,
): { frames: TelemetryFrame[]; events: SyntheticEvent[] } {
  const profile = normalizeProfile(rawProfile);
  const durationSec = profile.durationSec;
  const count = Math.round(durationSec / STEP_SEC) + 1;
  const frames: TelemetryFrame[] = [];
  const events: SyntheticEvent[] = [];

  const focalUmPerUrad = project.focalLengthMm * 0.001;
  const onset = Math.min(profile.onsetSec, Math.max(1.0, durationSec - 4.0));
  const obstStart = onset;
  const obstEnd = Math.min(durationSec - 1.5, onset + Math.max(3.6, durationSec * 0.18));
  const dropoutStart = onset + 1.0;
  const dropoutEnd = Math.min(durationSec - 1.5, dropoutStart + Math.max(4.0, durationSec * 0.2));

  let onsetLogged = false;
  let thresholdLogged = false;
  let recoveryLogged = false;
  let obstStartLogged = false;
  let obstEndLogged = false;
  let dropoutStartLogged = false;
  let dropoutEndLogged = false;

  for (let i = 0; i < count; i++) {
    const t = roundTo(i * STEP_SEC, 1);

    let rawPitch = 0;
    let rawYaw = 0;
    let scint = 0.03 + profile.turbulenceIndex * 0.11;
    let scenarioBrightness = profile.relativeBrightnessPct;
    let obstructionActive = false;
    let observationAvailable = profile.observationAvailable;

    if (profile.scenario === 'stable-observation') {
      rawPitch = profile.markerPositionUrad * 0.2 + 6 * Math.sin(t * 0.75);
      rawYaw = -5 * Math.cos(t * 0.65);
    } else if (profile.scenario === 'reduced-brightness') {
      rawPitch = profile.markerPositionUrad * 0.65 + 8 * Math.sin(t * 0.8);
      rawYaw = -6 * Math.cos(t * 0.6);
      if (t >= onset) {
        const dip = Math.exp(-Math.pow((t - (onset + durationSec * 0.22)) / (durationSec * 0.16), 2));
        scenarioBrightness = clamp(profile.relativeBrightnessPct * (1 - 0.55 * dip), 6, 100);
      }
    } else if (profile.scenario === 'marker-displacement') {
      if (t >= onset) {
        const dt = t - onset;
        const stepDecay = profile.controlLoopEnabled
          ? Math.exp(-dt / 3.4)
          : 1.0 - 0.06 * Math.sin(dt * 0.4);
        rawPitch =
          profile.markerPositionUrad * stepDecay +
          (profile.peakTiltUrad * 0.35) * stepDecay +
          12 * Math.sin(2 * Math.PI * profile.frequencyHz * dt) * Math.exp(-dt / 8);
        rawYaw =
          -0.46 * profile.markerPositionUrad * stepDecay +
          8 * Math.cos(2 * Math.PI * (profile.frequencyHz * 0.7) * dt) * Math.exp(-dt / 9);
      } else {
        rawPitch = profile.markerPositionUrad * 0.12 + 7 * Math.sin(t * 0.85);
        rawYaw = -5 * Math.cos(t * 0.7);
      }
    } else if (profile.scenario === 'temporary-obstruction') {
      rawPitch = profile.markerPositionUrad * 0.8 + 10 * Math.sin(t * 0.9);
      rawYaw = -8 * Math.cos(t * 0.75);
      if (profile.simulatedObstruction && t >= obstStart && t <= obstEnd) {
        obstructionActive = true;
        scenarioBrightness = 0;
      }
    } else if (profile.scenario === 'missing-observation') {
      const burstCenter = onset + durationSec * 0.2;
      const env = Math.exp(-Math.pow((t - burstCenter) / 4.2, 2));
      const loopFactor = profile.controlLoopEnabled ? 0.38 : 1.0;
      rawPitch =
        profile.markerPositionUrad +
        profile.peakTiltUrad * env * loopFactor * Math.sin(2 * Math.PI * profile.frequencyHz * t);
      rawYaw =
        -0.4 * profile.markerPositionUrad +
        0.5 * profile.peakTiltUrad * env * loopFactor * Math.cos(2 * Math.PI * profile.frequencyHz * t);
      scint = 0.05 + profile.turbulenceIndex * (0.15 + 0.55 * env);
      // In missing-observation scenario, when toggle is false or inside dropout window, telemetry is unavailable
      if (!profile.observationAvailable || (t >= dropoutStart && t <= dropoutEnd)) {
        observationAvailable = false;
      }
    }

    // Also honor manual obstruction toggle in non-temporary scenarios immediately across the run
    if (profile.scenario !== 'temporary-obstruction' && profile.simulatedObstruction) {
      obstructionActive = true;
      scenarioBrightness = 0;
    }

    // Also honor manual observationAvailable = false across all scenarios
    if (!profile.observationAvailable) {
      observationAvailable = false;
    }

    const jitterPitch = 2.0 * Math.sin(t * 4.3 + 0.4) * (1 + profile.turbulenceIndex);
    const jitterYaw = 1.8 * Math.cos(t * 3.7 + 1.1) * (1 + profile.turbulenceIndex);

    const pitchErrUrad = roundTo(rawPitch + jitterPitch, 1);
    const yawErrUrad = roundTo(rawYaw + jitterYaw, 1);
    const totalAngularErrUrad = roundTo(Math.hypot(pitchErrUrad, yawErrUrad), 1);

    const fsmGain = profile.controlLoopEnabled && !obstructionActive && observationAvailable ? -0.92 : 0;
    const fsmPitchCmdUrad = roundTo(pitchErrUrad * fsmGain, 1);
    const fsmYawCmdUrad = roundTo(yawErrUrad * fsmGain, 1);

    const qpdOffsetXUm = roundTo(yawErrUrad * focalUmPerUrad * 1.4, 1);
    const qpdOffsetYUm = roundTo(pitchErrUrad * focalUmPerUrad * 1.4, 1);

    const brightnessPenaltyDb =
      scenarioBrightness <= 0 ? 24 : 10 * Math.log10(100 / Math.max(5, scenarioBrightness));
    const baselineDbm = -18.4;
    const pointingLossDb = Math.pow(totalAngularErrUrad / 135, 2) * 3.8;
    const scintLossDb = scint * 2.1;
    const rxPowerDbm = roundTo(
      clamp(baselineDbm - pointingLossDb - scintLossDb - brightnessPenaltyDb, -46.0, -17.5),
      2,
    );

    let trackingState: TrackingState = 'ALIGNED';
    if (obstructionActive || !observationAvailable || totalAngularErrUrad >= 180 || rxPowerDbm <= -31.0) {
      trackingState = 'THRESHOLD_EXCEEDED';
    } else if (totalAngularErrUrad >= 95 || scenarioBrightness < 45) {
      trackingState = 'DEGRADED';
    } else if (totalAngularErrUrad >= 35 || scenarioBrightness < 70) {
      trackingState = 'TRANSIENT';
    }

    const dataValid = observationAvailable && !obstructionActive && rxPowerDbm > -38.5;

    const relativeBrightnessPct = observationAvailable
      ? roundTo(clamp(scenarioBrightness, 0, 100), 1)
      : null;
    const markerObservationUrad =
      observationAvailable && !obstructionActive ? roundTo(pitchErrUrad, 1) : null;

    frames.push({
      tSec: t,
      pitchErrUrad,
      yawErrUrad,
      totalAngularErrUrad,
      fsmPitchCmdUrad,
      fsmYawCmdUrad,
      qpdOffsetXUm,
      qpdOffsetYUm,
      rxPowerDbm,
      scintillationIndex: roundTo(scint, 3),
      trackingState,
      dataValid,
      relativeBrightnessPct,
      markerObservationUrad,
      expectedBrightnessPct: roundTo(profile.relativeBrightnessPct, 1),
      expectedMarkerUrad: roundTo(profile.markerPositionUrad, 1),
      obstructionActive,
      observationAvailable,
    });

    if (profile.scenario === 'marker-displacement' && !onsetLogged && t >= onset) {
      onsetLogged = true;
      events.push({
        id: `evt-onset-${i}`,
        tSec: t,
        severity: 'warning',
        category: 'DISTURBANCE',
        title: 'Marker step displacement onset',
        detail: `Synthetic marker shifted toward ${profile.markerPositionUrad} µrad at t=${t.toFixed(1)} s.`,
      });
    }

    if (obstructionActive && !obstStartLogged) {
      obstStartLogged = true;
      events.push({
        id: `evt-obst-start-${i}`,
        tSec: t,
        severity: 'error',
        category: 'OBSTRUCTION',
        title: 'Simulated optical obstruction active',
        detail: `Beam path occluded at t=${t.toFixed(1)} s; relative brightness dropped to 0%.`,
      });
    }

    if (obstStartLogged && !obstEndLogged && !obstructionActive) {
      obstEndLogged = true;
      events.push({
        id: `evt-obst-end-${i}`,
        tSec: t,
        severity: 'nominal',
        category: 'OBSTRUCTION',
        title: 'Simulated obstruction cleared',
        detail: `Optical path continuity restored at t=${t.toFixed(1)} s.`,
      });
    }

    if (!observationAvailable && !dropoutStartLogged) {
      dropoutStartLogged = true;
      events.push({
        id: `evt-drop-start-${i}`,
        tSec: t,
        severity: 'error',
        category: 'VALIDATION',
        title: 'Observation telemetry unavailable',
        detail: `Receiver observation stream marked UNAVAILABLE starting t=${t.toFixed(1)} s.`,
      });
    }

    if (dropoutStartLogged && !dropoutEndLogged && observationAvailable) {
      dropoutEndLogged = true;
      events.push({
        id: `evt-drop-end-${i}`,
        tSec: t,
        severity: 'nominal',
        category: 'VALIDATION',
        title: 'Observation telemetry restored',
        detail: `Synthetic receiver readout resumed at t=${t.toFixed(1)} s.`,
      });
    }

    if (!thresholdLogged && trackingState === 'THRESHOLD_EXCEEDED' && !obstructionActive && observationAvailable) {
      thresholdLogged = true;
      events.push({
        id: `evt-thresh-${i}`,
        tSec: t,
        severity: 'error',
        category: 'THRESHOLD',
        title: 'Angular tolerance envelope exceeded',
        detail: `Total angular offset reached ${totalAngularErrUrad.toFixed(1)} µrad (> 180 µrad threshold).`,
      });
    }

    if (
      thresholdLogged &&
      !recoveryLogged &&
      profile.controlLoopEnabled &&
      t > onset + 1.0 &&
      trackingState === 'ALIGNED'
    ) {
      recoveryLogged = true;
      events.push({
        id: `evt-rec-${i}`,
        tSec: t,
        severity: 'nominal',
        category: 'ADVISORY',
        title: 'Returned inside synthetic 35 µrad band',
        detail: `Synthetic trajectory converged to ${totalAngularErrUrad.toFixed(1)} µrad at t=${t.toFixed(1)} s.`,
      });
    }
  }

  events.unshift({
    id: 'evt-init',
    tSec: 0,
    severity: 'info',
    category: 'VALIDATION',
    title: `Scenario initialized (${profile.scenario})`,
    detail: `Generated ${frames.length} synthetic frames over ${durationSec.toFixed(0)} s (${STEP_SEC} s step) for ${project.code}.`,
  });

  return { frames, events: events.sort((a, b) => a.tSec - b.tSec) };
}

export function buildRecommendation(
  frame: TelemetryFrame,
  profile: PerturbationProfile,
  project: OpticalProject,
): AlignmentRecommendation {
  if (!frame.observationAvailable) {
    return {
      id: `rec-missing-${frame.tSec}`,
      actionTitle: 'Hold Advisory — Observation Data Unavailable',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      proposedPowerGainDb: null,
      state: 'UNAVAILABLE',
      summary:
        'Synthetic observation availability is false at this timestamp. No trim calculation is performed to avoid fabricating unmeasured state.',
      reasoningSteps: [
        {
          label: 'Observation Stream',
          observation: 'UNAVAILABLE',
          threshold: 'Required for centroid computation',
          provenance: 'unavailable',
        },
        {
          label: 'Brightness Readout',
          observation: 'UNAVAILABLE',
          threshold: 'Source telemetry missing',
          provenance: 'unavailable',
        },
      ],
      phase2Requirement:
        'Visual educational simulation only. Physical QPD hardware link is not connected in Phase 2.',
    };
  }

  if (frame.obstructionActive) {
    return {
      id: `rec-obstruct-${frame.tSec}`,
      actionTitle: 'Freeze Loop — Simulated Optical Path Obstruction',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      proposedPowerGainDb: null,
      state: 'UNAVAILABLE',
      summary:
        'Simulated beam obstruction blocks the optical channel, dropping relative brightness to 0%. Advisory control suspends trim commands until line-of-sight clears.',
      reasoningSteps: [
        {
          label: 'Channel Continuity',
          observation: 'OCCLUDED (0.0% brightness)',
          threshold: '> 15% relative brightness',
          provenance: 'simulated-input',
        },
        {
          label: 'Marker Observation',
          observation: 'UNAVAILABLE (Obstructed)',
          threshold: 'Clear optical path required',
          provenance: 'unavailable',
        },
      ],
      phase2Requirement:
        'Visual educational simulation only. Physical shutter interlocks are out of scope for Phase 2.',
    };
  }

  if (!frame.dataValid) {
    return {
      id: `rec-unavail-${frame.tSec}`,
      actionTitle: 'Hold Last Valid Pose — Signal Below Capture Floor',
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
      proposedPowerGainDb: null,
      state: 'UNAVAILABLE',
      summary:
        'Synthetic received brightness/power dropped below the -38.5 dBm QPD linear capture floor.',
      reasoningSteps: [
        {
          label: 'Relative Brightness',
          observation:
            frame.relativeBrightnessPct !== null ? `${frame.relativeBrightnessPct.toFixed(1)}%` : 'UNAVAILABLE',
          threshold: '> 12.0% minimum capture',
          provenance: 'simulated-input',
        },
        {
          label: 'Rx Optical Power Check',
          observation: `${frame.rxPowerDbm.toFixed(2)} dBm`,
          threshold: '> -38.50 dBm capture floor',
          provenance: 'simulated-input',
        },
      ],
      phase2Requirement:
        'Visual educational simulation only; physical coarse acquisition is deferred beyond Phase 2.',
    };
  }

  if (frame.totalAngularErrUrad < 35) {
    return {
      id: `rec-hold-${frame.tSec}`,
      actionTitle: 'Maintain Optical Axis Lock (Zero Trim Advisory)',
      pitchTrimUrad: 0,
      yawTrimUrad: 0,
      proposedResidualUrad: roundTo(frame.totalAngularErrUrad * 0.85, 1),
      proposedPowerGainDb: 0.05,
      state:
        frame.relativeBrightnessPct !== null && frame.relativeBrightnessPct < 55
          ? 'CAUTION_ADVISORY'
          : 'NOMINAL_ADVISORY',
      summary:
        frame.relativeBrightnessPct !== null && frame.relativeBrightnessPct < 55
          ? `Optical axis stays within 35 µrad, though reduced synthetic brightness (${frame.relativeBrightnessPct.toFixed(1)}%) narrows signal margin.`
          : 'Synthetic angular offset remains inside the 35 µrad nominal optical centerline band.',
      reasoningSteps: [
        {
          label: 'Marker / Angular Offset',
          observation: `${frame.totalAngularErrUrad.toFixed(1)} µrad`,
          threshold: '< 35.0 µrad nominal band',
          provenance: 'simulated-input',
        },
        {
          label: 'Relative Brightness',
          observation: `${(frame.relativeBrightnessPct ?? 0).toFixed(1)}%`,
          threshold: '>= 55.0% nominal margin',
          provenance: 'simulated-input',
        },
        {
          label: 'Proposed Residual (Synthetic)',
          observation: `${roundTo(frame.totalAngularErrUrad * 0.85, 1)} µrad`,
          threshold: 'Analytical estimate only',
          provenance: 'proposed-performance',
        },
      ],
      phase2Requirement:
        'Visual educational simulation only; physical FSM feedback is not attached.',
    };
  }

  const trimPitch = roundTo(-frame.pitchErrUrad * 0.92, 1);
  const trimYaw = roundTo(-frame.yawErrUrad * 0.92, 1);
  const proposedResidual = roundTo(frame.totalAngularErrUrad * 0.12, 1);
  const nominalPower = -18.4 - frame.scintillationIndex * 2.1;
  const proposedGain = roundTo(Math.max(0, nominalPower - frame.rxPowerDbm), 2);

  return {
    id: `rec-trim-${frame.tSec}`,
    actionTitle: `Apply FSM Trim (${trimPitch >= 0 ? '+' : ''}${trimPitch} µrad Pitch, ${trimYaw >= 0 ? '+' : ''}${trimYaw} µrad Yaw)`,
    pitchTrimUrad: trimPitch,
    yawTrimUrad: trimYaw,
    proposedResidualUrad: proposedResidual,
    proposedPowerGainDb: proposedGain,
    state: frame.totalAngularErrUrad >= 180 ? 'CAUTION_ADVISORY' : 'NOMINAL_ADVISORY',
    summary: `Synthetic marker displacement (${frame.qpdOffsetXUm.toFixed(1)} µm, ${frame.qpdOffsetYUm.toFixed(1)} µm) indicates ${frame.totalAngularErrUrad.toFixed(1)} µrad pointing deviation. Counter-steering FSM axes by 92% proportional gain is projected to recenter the optical beam.`,
    reasoningSteps: [
      {
        label: 'Pitch / Yaw Deviation',
        observation: `${frame.pitchErrUrad.toFixed(1)} / ${frame.yawErrUrad.toFixed(1)} µrad`,
        threshold: 'Nominal < 35.0 µrad',
        provenance: 'simulated-input',
      },
      {
        label: 'QPD Centroid Displacement',
        observation: `ΔX ${frame.qpdOffsetXUm.toFixed(1)} µm, ΔY ${frame.qpdOffsetYUm.toFixed(1)} µm`,
        threshold: `Detector radius ${project.qpdRadiusUm} µm`,
        provenance: 'simulated-input',
      },
      {
        label: 'Proportional Control Law',
        observation: profile.controlLoopEnabled
          ? 'Active synthetic compensation (-0.92 gain)'
          : 'Open-loop advisory only (-0.92 gain)',
        threshold: 'Deterministic educational model',
        provenance: 'proposed-performance',
      },
    ],
    phase2Requirement:
      'Visual educational simulation only; physical hardware actuation is out of scope.',
  };
}

export function buildValidationChecks(frame: TelemetryFrame): ValidationCheck[] {
  return [
    {
      id: 'val-avail',
      label: 'Observation Availability',
      status: frame.observationAvailable ? 'valid' : 'unavailable',
      provenance: frame.observationAvailable ? 'simulated-input' : 'unavailable',
      detail: frame.observationAvailable
        ? 'Synthetic receiver observation stream active.'
        : 'Observation stream unavailable at inspected timestamp.',
    },
    {
      id: 'val-obstruction',
      label: 'Optical Path Continuity',
      status: frame.obstructionActive ? 'warning' : 'valid',
      provenance: 'simulated-input',
      detail: frame.obstructionActive
        ? 'Simulated obstruction active in channel plane.'
        : 'No simulated obstruction in free-space channel.',
    },
    {
      id: 'val-brightness',
      label: 'Relative Brightness Margin',
      status:
        frame.relativeBrightnessPct === null
          ? 'unavailable'
          : frame.relativeBrightnessPct < 45
            ? 'warning'
            : 'valid',
      provenance: frame.relativeBrightnessPct === null ? 'unavailable' : 'simulated-input',
      detail:
        frame.relativeBrightnessPct === null
          ? 'Brightness reading unavailable.'
          : `Synthetic brightness at ${frame.relativeBrightnessPct.toFixed(1)}%.`,
    },
    {
      id: 'val-hw-qpd',
      label: 'Physical Bench Telemetry',
      status: 'unavailable',
      provenance: 'measured-unavailable',
      detail: 'No physical hardware connected (educational simulation only).',
    },
  ];
}

export function createPresetExperiments(): ExperimentRecord[] {
  const proj1 = SYNTHETIC_PROJECTS[0];
  const proj2 = SYNTHETIC_PROJECTS[1];

  return EDUCATIONAL_SCENARIOS.map((scen, idx) => {
    const project = idx === 3 ? proj2 : proj1;
    const generated = generateSyntheticTelemetry(scen.defaults, project);
    return {
      id: `EXP-SCEN-0${idx + 1}`,
      projectId: project.id,
      name: `${scen.label} — Educational Preset`,
      createdAt: `2026-12-2${idx}T10:00:00Z`,
      isPreset: true,
      sourceLabel: `SYNTHETIC SCENARIO · 0${idx + 1}`,
      algorithmVersion: DEFAULT_SIMULATION_RULE_VERSION,
      notes: scen.shortDescription,
      profile: { ...scen.defaults, algorithmVersion: DEFAULT_SIMULATION_RULE_VERSION },
      frames: generated.frames,
      events: generated.events,
    };
  });
}
