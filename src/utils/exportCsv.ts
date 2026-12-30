import { SYNTHETIC_PROJECTS } from '../data/syntheticExperiments.ts';
import type { ExperimentRecord } from '../types/optialign.ts';
import {
  DEFAULT_SIMULATION_RULE_VERSION,
  evaluateHistoricalOrSelectedAlgorithm,
  evaluateWithSimulationAlgorithm,
  getAlgorithmDescriptor,
  isLegacyRuleVersion,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
} from './simulationEngineSelector.ts';

function escapeCsvCell(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return 'UNAVAILABLE';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildExperimentCsv(
  experiment: ExperimentRecord,
  overrideAlgorithm?: string | null,
): string {
  const historicalRule = resolveHistoricalAlgorithmVersion(
    experiment.algorithmVersion ?? experiment.profile.algorithmVersion,
    experiment.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
  );
  const reevalDesc = overrideAlgorithm ? getAlgorithmDescriptor(overrideAlgorithm) : null;
  const effectiveRule = reevalDesc ? reevalDesc.ruleVersion : historicalRule;
  const modeLabel =
    effectiveRule === LEGACY_V1_RULE_VERSION
      ? 'Legacy V1 (optialign-rules-v0.4.0)'
      : getAlgorithmDescriptor(effectiveRule).shortLabel;

  const project =
    SYNTHETIC_PROJECTS.find((p) => p.id === experiment.projectId) ?? SYNTHETIC_PROJECTS[0];

  const metadataHeader = [
    `# OptiAlign Synthetic Observation Export (Simulation Only)`,
    `# Experiment ID: ${experiment.id}`,
    `# Experiment Name: ${experiment.name}`,
    `# Scenario: ${experiment.profile.scenario}`,
    `# Duration (s): ${experiment.profile.durationSec}`,
    `# Historical Attribution: ${historicalRule}`,
    `# Evaluated Mode: ${modeLabel}`,
    `# Rule Version: ${effectiveRule}`,
    ...(isLegacyRuleVersion(historicalRule) && reevalDesc
      ? [`# Scope Note: Re-evaluated under ${reevalDesc.ruleVersion}; original historical V1 (${historicalRule}) preserved separately.`]
      : []),
    `# Provenance: SYNTHETIC_SIMULATION_ONLY (No physical hardware telemetry)`,
  ];

  const columns = [
    'timestamp_s',
    'scenario',
    'observation_available',
    'obstruction_active',
    'relative_brightness_pct',
    'marker_observation_urad',
    'expected_marker_urad',
    'pitch_error_urad',
    'yaw_error_urad',
    'total_offset_urad',
    'qpd_offset_x_um',
    'qpd_offset_y_um',
    'est_rx_power_dbm',
    'tracking_state',
    'rule_version',
    'decision_state',
    'evidence_state',
    'pitch_trim_urad',
    'yaw_trim_urad',
    'proposed_residual_urad',
  ];

  const rows = experiment.frames.map((f) => {
    const ev = reevalDesc
      ? evaluateWithSimulationAlgorithm(f, project, reevalDesc.id)
      : evaluateHistoricalOrSelectedAlgorithm(f, project, effectiveRule);
    const isAction = ev.decisionState === 'CORRECTION SUGGESTED' || ev.decisionState === 'HOLD';
    return [
      f.tSec.toFixed(1),
      experiment.profile.scenario,
      f.observationAvailable,
      f.obstructionActive,
      f.relativeBrightnessPct !== null ? f.relativeBrightnessPct.toFixed(1) : null,
      f.markerObservationUrad !== null ? f.markerObservationUrad.toFixed(1) : null,
      f.expectedMarkerUrad.toFixed(1),
      f.pitchErrUrad.toFixed(1),
      f.yawErrUrad.toFixed(1),
      f.totalAngularErrUrad.toFixed(1),
      f.qpdOffsetXUm.toFixed(1),
      f.qpdOffsetYUm.toFixed(1),
      f.rxPowerDbm.toFixed(2),
      f.trackingState,
      effectiveRule,
      ev.decisionState,
      ev.evidenceState,
      isAction && ev.pitchTrimUrad !== null ? ev.pitchTrimUrad.toFixed(2) : null,
      isAction && ev.yawTrimUrad !== null ? ev.yawTrimUrad.toFixed(2) : null,
      isAction && ev.proposedResidualUrad !== null ? ev.proposedResidualUrad.toFixed(2) : null,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [...metadataHeader, columns.join(','), ...rows].join('\r\n');
}
