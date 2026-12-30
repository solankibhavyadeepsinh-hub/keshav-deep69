import type {
  AlignmentRecommendation,
  DecisionEvaluation,
  OpticalProject,
  PerturbationProfile,
  TelemetryFrame,
} from '../types/optialign.ts';
import { evaluateDecision } from './decisionEngine.ts';
import {
  evaluateDecisionV22,
  evaluateDecisionV22Balanced,
  METHOD_B_V22_BALANCED_RULE_VERSION,
  METHOD_B_V22_RULE_VERSION,
} from './decisionEngineV22.ts';

export type SimulationAlgorithmMode = 'v2.2-65' | 'v2.2-62';

export type SimulationRuleVersion =
  | typeof METHOD_B_V22_RULE_VERSION
  | typeof METHOD_B_V22_BALANCED_RULE_VERSION;

export const LEGACY_V1_RULE_VERSION = 'optialign-rules-v0.4.0';

export const DEFAULT_SIMULATION_ALGORITHM_MODE: SimulationAlgorithmMode = 'v2.2-65';
export const DEFAULT_SIMULATION_RULE_VERSION: SimulationRuleVersion = METHOD_B_V22_RULE_VERSION;

export interface SimulationAlgorithmDescriptor {
  id: SimulationAlgorithmMode;
  ruleVersion: SimulationRuleVersion;
  shortLabel: string;
  label: string;
  modeTag: 'SAFETY-FIRST' | 'BALANCED';
  verifyFloorPct: number;
  summary: string;
  tradeoffNote: string;
}

export const SIMULATION_ALGORITHM_OPTIONS: readonly SimulationAlgorithmDescriptor[] = [
  {
    id: 'v2.2-65',
    ruleVersion: METHOD_B_V22_RULE_VERSION,
    shortLabel: 'Safety-First (V2.2-65)',
    label: 'V2.2-65 · Safety-First Default',
    modeTag: 'SAFETY-FIRST',
    verifyFloorPct: 65.0,
    summary:
      'Frozen Phase 12D Safety-First rule engine (65% brightness verification floor, strict sigma_I^2 >= 0.25 gating, pitch-marker yaw consistency, null non-action trims).',
    tradeoffNote:
      'Prioritizes zero unsafe actions (0/607 on Phase 12D synthetic robustness suite) over coverage (53.6% on Phase 12D unseen suite). Simulation only.',
  },
  {
    id: 'v2.2-62',
    ruleVersion: METHOD_B_V22_BALANCED_RULE_VERSION,
    shortLabel: 'Balanced (V2.2-62)',
    label: 'V2.2-62 · Balanced Mode',
    modeTag: 'BALANCED',
    verifyFloorPct: 62.0,
    summary:
      'Frozen Phase 12D Balanced rule engine (62% brightness verification floor, strict sigma_I^2 >= 0.25 gating, pitch-marker yaw consistency, null non-action trims).',
    tradeoffNote:
      'Preserves 100% pure-yaw coverage with higher coverage (55.8% unseen) and minimal residual unsafe HOLD risk (1/607 robustness). Simulation only.',
  },
] as const;

export function resolveSimulationAlgorithmMode(
  raw?: string | null,
): SimulationAlgorithmMode {
  if (!raw || typeof raw !== 'string') return DEFAULT_SIMULATION_ALGORITHM_MODE;
  const norm = raw.trim().toLowerCase();
  if (
    norm === 'v2.2-62' ||
    norm === METHOD_B_V22_BALANCED_RULE_VERSION.toLowerCase() ||
    norm === 'balanced'
  ) {
    return 'v2.2-62';
  }
  return DEFAULT_SIMULATION_ALGORITHM_MODE;
}

export function getRuleVersionForMode(
  mode: SimulationAlgorithmMode,
): SimulationRuleVersion {
  return mode === 'v2.2-62'
    ? METHOD_B_V22_BALANCED_RULE_VERSION
    : METHOD_B_V22_RULE_VERSION;
}

export function resolveSimulationRuleVersion(
  raw?: string | null,
): SimulationRuleVersion {
  return getRuleVersionForMode(resolveSimulationAlgorithmMode(raw));
}

/**
 * Preserves historical legacy V1 (optialign-rules-v0.4.0) attribution when an existing saved
 * or imported record omits algorithmVersion or specifies v0.4.0, without silently relabeling it as V2.2.
 */
export function resolveHistoricalAlgorithmVersion(
  raw?: string | null,
  fallbackRule?: string | null,
): string {
  const candidate = raw && raw.trim() ? raw.trim() : fallbackRule?.trim();
  if (!candidate) return LEGACY_V1_RULE_VERSION;
  const norm = candidate.toLowerCase();
  if (norm === 'v2.2-62' || norm === METHOD_B_V22_BALANCED_RULE_VERSION.toLowerCase() || norm === 'balanced') {
    return METHOD_B_V22_BALANCED_RULE_VERSION;
  }
  if (norm === 'v2.2-65' || norm === METHOD_B_V22_RULE_VERSION.toLowerCase() || norm === 'safety-first') {
    return METHOD_B_V22_RULE_VERSION;
  }
  if (norm === LEGACY_V1_RULE_VERSION || norm === 'v1' || norm === 'legacy') {
    return LEGACY_V1_RULE_VERSION;
  }
  return LEGACY_V1_RULE_VERSION;
}

export function isLegacyRuleVersion(raw?: string | null): boolean {
  return resolveHistoricalAlgorithmVersion(raw) === LEGACY_V1_RULE_VERSION;
}

export function summarizeExperimentRuleVersions(rules: readonly string[]): string {
  const unique = Array.from(new Set(rules.filter((r) => Boolean(r && r.trim()))));
  if (unique.length === 0) return 'N/A';
  if (unique.length === 1) return unique[0];
  return `MIXED (${unique.join(' + ')})`;
}

export function getAlgorithmDescriptor(
  raw?: string | null,
): SimulationAlgorithmDescriptor {
  const mode = resolveSimulationAlgorithmMode(raw);
  return (
    SIMULATION_ALGORITHM_OPTIONS.find((opt) => opt.id === mode) ??
    SIMULATION_ALGORITHM_OPTIONS[0]
  );
}

/**
 * Hard safeguard ensuring VERIFY, INSPECT, and NO DATA never expose or transmit
 * actionable trim values, HOLD carries zero trim, and only CORRECTION SUGGESTED
 * may emit nonzero steering advisories.
 */
export function sanitizeDecisionTrims(evalRes: DecisionEvaluation): DecisionEvaluation {
  if (
    evalRes.decisionState === 'VERIFY' ||
    evalRes.decisionState === 'INSPECT' ||
    evalRes.decisionState === 'NO DATA'
  ) {
    return {
      ...evalRes,
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
    };
  }
  if (evalRes.decisionState === 'HOLD') {
    return {
      ...evalRes,
      pitchTrimUrad: 0,
      yawTrimUrad: 0,
    };
  }
  return evalRes;
}

export function evaluateWithSimulationAlgorithm(
  frame: TelemetryFrame,
  project: OpticalProject,
  algorithmInput?: string | null,
): DecisionEvaluation {
  const mode = resolveSimulationAlgorithmMode(algorithmInput);
  const raw =
    mode === 'v2.2-62'
      ? evaluateDecisionV22Balanced(frame, project)
      : evaluateDecisionV22(frame, project);
  return sanitizeDecisionTrims(raw);
}

/**
 * Evaluates a frame strictly under the stored historical or explicit Phase 13 rule version
 * (dispatching legacy optialign-rules-v0.4.0 records to V1 evaluateDecision, never V2.2).
 */
export function evaluateHistoricalOrSelectedAlgorithm(
  frame: TelemetryFrame,
  project: OpticalProject,
  ruleVersionInput?: string | null,
): DecisionEvaluation {
  const resolved = resolveHistoricalAlgorithmVersion(ruleVersionInput);
  if (resolved === LEGACY_V1_RULE_VERSION) {
    return sanitizeDecisionTrims(evaluateDecision(frame, project));
  }
  return evaluateWithSimulationAlgorithm(frame, project, resolved);
}

export function hasDisplayableTrims(evalRes: DecisionEvaluation): boolean {
  return (
    evalRes.decisionState === 'CORRECTION SUGGESTED' &&
    evalRes.pitchTrimUrad !== null &&
    evalRes.yawTrimUrad !== null
  );
}

export function formatSafeTrimsLabel(evalRes: DecisionEvaluation): string {
  if (
    evalRes.decisionState === 'VERIFY' ||
    evalRes.decisionState === 'INSPECT' ||
    evalRes.decisionState === 'NO DATA'
  ) {
    return 'SUPPRESSED (Non-action state)';
  }
  if (evalRes.decisionState === 'HOLD') {
    return '0.0 µrad Pitch / 0.0 µrad Yaw (Hold)';
  }
  if (evalRes.pitchTrimUrad === null || evalRes.yawTrimUrad === null) {
    return 'UNAVAILABLE';
  }
  const p = `${evalRes.pitchTrimUrad >= 0 ? '+' : ''}${evalRes.pitchTrimUrad.toFixed(1)}`;
  const y = `${evalRes.yawTrimUrad >= 0 ? '+' : ''}${evalRes.yawTrimUrad.toFixed(1)}`;
  return `${p} µrad Pitch / ${y} µrad Yaw`;
}

export interface AlgorithmDecisionHistoryEntry {
  tSec: number;
  decisionState: DecisionEvaluation['decisionState'];
  evidenceState: DecisionEvaluation['evidenceState'];
  recommendationTitle: string;
  reason: string;
  brightnessPct: number | null;
  markerObsUrad: number | null;
  ruleVersion: string;
  pitchTrimUrad: number | null;
  yawTrimUrad: number | null;
  proposedResidualUrad: number | null;
}

export function buildDecisionHistoryWithAlgorithm(
  frames: TelemetryFrame[],
  project: OpticalProject,
  algorithmInput?: string | null,
): AlgorithmDecisionHistoryEntry[] {
  const ruleVersion = resolveSimulationRuleVersion(algorithmInput);
  const transitions: AlgorithmDecisionHistoryEntry[] = [];
  let lastKey = '';

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const evalRes = sanitizeDecisionTrims(
      evaluateWithSimulationAlgorithm(frame, project, ruleVersion),
    );
    const key = `${evalRes.decisionState}|${evalRes.evidenceState}`;
    if (key !== lastKey || i === frames.length - 1) {
      transitions.push({
        tSec: frame.tSec,
        decisionState: evalRes.decisionState,
        evidenceState: evalRes.evidenceState,
        recommendationTitle: evalRes.recommendationTitle,
        reason: evalRes.reason,
        brightnessPct: frame.relativeBrightnessPct,
        markerObsUrad: frame.markerObservationUrad,
        ruleVersion,
        pitchTrimUrad: evalRes.pitchTrimUrad,
        yawTrimUrad: evalRes.yawTrimUrad,
        proposedResidualUrad: evalRes.proposedResidualUrad,
      });
      lastKey = key;
    }
  }

  return transitions;
}

export function buildDecisionHistoryForRule(
  frames: TelemetryFrame[],
  project: OpticalProject,
  ruleVersionInput?: string | null,
): AlgorithmDecisionHistoryEntry[] {
  const ruleVersion = resolveHistoricalAlgorithmVersion(ruleVersionInput);
  const transitions: AlgorithmDecisionHistoryEntry[] = [];
  let lastKey = '';

  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    const evalRes = sanitizeDecisionTrims(
      evaluateHistoricalOrSelectedAlgorithm(frame, project, ruleVersion),
    );
    const key = `${evalRes.decisionState}|${evalRes.evidenceState}`;
    if (key !== lastKey || i === frames.length - 1) {
      transitions.push({
        tSec: frame.tSec,
        decisionState: evalRes.decisionState,
        evidenceState: evalRes.evidenceState,
        recommendationTitle: evalRes.recommendationTitle,
        reason: evalRes.reason,
        brightnessPct: frame.relativeBrightnessPct,
        markerObsUrad: frame.markerObservationUrad,
        ruleVersion,
        pitchTrimUrad: evalRes.pitchTrimUrad,
        yawTrimUrad: evalRes.yawTrimUrad,
        proposedResidualUrad: evalRes.proposedResidualUrad,
      });
      lastKey = key;
    }
  }

  return transitions;
}

export interface SimulationCoverageSummary {
  mode: SimulationAlgorithmMode;
  ruleVersion: SimulationRuleVersion;
  modeTag: 'SAFETY-FIRST' | 'BALANCED';
  totalFrames: number;
  decisiveCount: number;
  holdCount: number;
  correctionCount: number;
  abstainCount: number;
  verifyCount: number;
  inspectCount: number;
  noDataCount: number;
  coveragePct: number | null;
  uncertaintyPct: number | null;
}

export function computeSimulationCoverageMetrics(
  frames: readonly TelemetryFrame[],
  project: OpticalProject,
  algorithmInput?: string | null,
): SimulationCoverageSummary {
  const desc = getAlgorithmDescriptor(algorithmInput);
  let holdCount = 0;
  let correctionCount = 0;
  let verifyCount = 0;
  let inspectCount = 0;
  let noDataCount = 0;

  for (const f of frames) {
    const ev = evaluateWithSimulationAlgorithm(f, project, desc.id);
    if (ev.decisionState === 'HOLD') holdCount += 1;
    else if (ev.decisionState === 'CORRECTION SUGGESTED') correctionCount += 1;
    else if (ev.decisionState === 'VERIFY') verifyCount += 1;
    else if (ev.decisionState === 'INSPECT') inspectCount += 1;
    else noDataCount += 1;
  }

  const totalFrames = frames.length;
  const decisiveCount = holdCount + correctionCount;
  const abstainCount = verifyCount + inspectCount + noDataCount;

  return {
    mode: desc.id,
    ruleVersion: desc.ruleVersion,
    modeTag: desc.modeTag,
    totalFrames,
    decisiveCount,
    holdCount,
    correctionCount,
    abstainCount,
    verifyCount,
    inspectCount,
    noDataCount,
    coveragePct: totalFrames > 0 ? Math.round((decisiveCount / totalFrames) * 1000) / 10 : null,
    uncertaintyPct: totalFrames > 0 ? Math.round((abstainCount / totalFrames) * 1000) / 10 : null,
  };
}

export function buildAlgorithmRecommendation(
  frame: TelemetryFrame,
  _profile: PerturbationProfile,
  project: OpticalProject,
  algorithmInput?: string | null,
): AlignmentRecommendation {
  const desc = getAlgorithmDescriptor(algorithmInput);
  const evalRes = evaluateWithSimulationAlgorithm(frame, project, desc.id);
  const state: AlignmentRecommendation['state'] =
    evalRes.decisionState === 'NO DATA' || evalRes.decisionState === 'INSPECT'
      ? 'UNAVAILABLE'
      : evalRes.decisionState === 'VERIFY'
        ? 'CAUTION_ADVISORY'
        : 'NOMINAL_ADVISORY';

  return {
    id: `rec-${desc.id}-${frame.tSec}`,
    actionTitle: evalRes.recommendationTitle,
    pitchTrimUrad: evalRes.pitchTrimUrad,
    yawTrimUrad: evalRes.yawTrimUrad,
    proposedResidualUrad: evalRes.proposedResidualUrad,
    proposedPowerGainDb: null,
    state,
    summary: evalRes.reason,
    reasoningSteps: evalRes.rulesTrace,
    phase2Requirement: `${desc.label} (${desc.ruleVersion}) — Simulation only; no physical hardware actuation attached.`,
  };
}
