import {
  EDUCATIONAL_SCENARIOS,
  generateSyntheticTelemetry,
} from '../data/syntheticExperiments.ts';
import type {
  DecisionEvaluation,
  DecisionState,
  ExperimentRecord,
  OpticalProject,
  ScenarioType,
  TelemetryFrame,
} from '../types/optialign.ts';
import { evaluateDecision } from './decisionEngine.ts';

export const BENCHMARK_RULE_VERSION = 'optialign-rules-v0.4.0';
export const DEFAULT_MULTI_SEEDS = [2026, 2027, 2028, 2029, 2030] as const;

export type BenchmarkMode = 'single' | 'multi' | 'batch' | 'randomized-blind' | 'multi-seed';

export interface BaselineEvaluation {
  timestampSec: number;
  decisionState: DecisionState;
  recommendationTitle: string;
  reason: string;
  supportingObservations: string[];
  missingEvidence: string[];
}

export type ObservationStratum = 'valid' | 'unavailable' | 'obstructed';

export interface BenchmarkCase {
  caseId: string;
  experimentId: string;
  experimentName: string;
  seed: number;
  scenario: ScenarioType;
  scenarioLabel: string;
  timestampSec: number;
  frame: TelemetryFrame;
  canonicalFrameHash: string;
  isDuplicateObservation: boolean;
  duplicateOfCaseId: string | null;
  stratum: ObservationStratum;
  expectedInterpretation: DecisionState;
  expectedShiftPresent: boolean;
  methodA: BaselineEvaluation;
  methodB: DecisionEvaluation;
  methodACorrect: boolean;
  methodBCorrect: boolean;
  methodsDisagree: boolean;
  isFailureOrUncertain: boolean;
  disagreementReason: string;
}

export interface RateMetric {
  numerator: number;
  denominator: number;
  percent: number | null;
  display: string;
}

export interface MethodMetrics {
  falseCorrectionRate: RateMetric;
  missedShiftRate: RateMetric;
  unresolvedCases: RateMetric;
  exactMatchRate: RateMetric;
  validExactMatchRate: RateMetric;
  incorrectRecommendationsCount: number;
  correctUncertaintyCount: number;
}

export interface StratumBreakdownRow {
  stratum: 'all' | 'valid' | 'unavailable' | 'obstructed';
  label: string;
  caseCount: number;
  methodACorrect: number;
  methodBCorrect: number;
  methodAIncorrect: number;
  methodBIncorrect: number;
  methodACorrectUncertainty: number;
  methodBCorrectUncertainty: number;
  methodDisagreements: number;
  methodBUnresolved: number;
  eligibilityNote: string;
}

export interface BenchmarkStrataCounts {
  allCases: number;
  availableStreams: number;
  validObservations: number;
  unavailableObservations: number;
  obstructedObservations: number;
  excludedObservations: number;
  methodDisagreements: number;
}

export interface ScenarioBreakdownRow {
  scenario: ScenarioType;
  label: string;
  totalCases: number;
  validCases: number;
  excludedCases: number;
  methodACorrect: number;
  methodBCorrect: number;
  methodAFalseCorrections: number;
  methodBFalseCorrections: number;
  methodAMissedShifts: number;
  methodBMissedShifts: number;
  methodDisagreements: number;
  unresolvedCases: number;
}

export interface SeedBreakdownRow {
  seed: number;
  totalCases: number;
  uniqueFrames: number;
  repeatedObservations: number;
  validObservations: number;
  unavailableObservations: number;
  obstructedObservations: number;
  excludedObservations: number;
  observationAvailabilityRate: RateMetric;
  methodAAgreement: RateMetric;
  methodBAgreement: RateMetric;
  methodDisagreements: number;
  unresolvedResponses: number;
}

export interface BenchmarkConfig {
  mode: BenchmarkMode;
  seed: number;
  seeds?: number[];
  batchSize: number;
  selectedExperimentIds: string[];
}

export interface DuplicateObservationPair {
  duplicateCaseId: string;
  duplicateSeed: number;
  firstCaseId: string;
  firstSeed: number;
  scenarioLabel: string;
  stratum: ObservationStratum;
  canonicalFrameHash: string;
}

export interface BenchmarkDeduplicationSummary {
  totalExecutedCases: number;
  uniqueObservationFrames: number;
  repeatedObservations: number;
  duplicateGroupsCount: number;
  validUniqueObservations: number;
  excludedUniqueObservations: number;
  unavailableUniqueObservations: number;
  obstructedUniqueObservations: number;
  repeatedPairs: DuplicateObservationPair[];
}

export interface ObservationReportingView {
  viewKey: 'all' | 'unique';
  label: string;
  sampleSize: number;
  availableStreamsCount: number;
  validCount: number;
  excludedCount: number;
  unavailableCount: number;
  obstructedCount: number;
  insufficientEvidenceCount: number;
  conflictingObservationCount: number;
  unresolvedTotalCount: number;
  methodDisagreementCount: number;
  observationAvailabilityRate: RateMetric;
  testCompletionRate: RateMetric;
  methodA: MethodMetrics;
  methodB: MethodMetrics;
  stratumBreakdown: StratumBreakdownRow[];
}

export interface LabelIndependenceAudit {
  outputsIsolatedFromOracle: boolean;
  scenarioLabelsIsolatedFromMethods: boolean;
  oracleSharesThresholdsWithMethodB: boolean;
  auditSummary: string;
  physicalValidationStatus: string;
}

export interface BenchmarkRunResult {
  runId: string;
  config: BenchmarkConfig;
  executedAtIso: string;
  ruleVersion: string;
  datasetDescription: string;
  evaluationUnit: string;
  seedsExecuted: number[];
  seedCount: number;
  sampleSize: number;
  totalExperiments: number;
  availableStreamsCount: number;
  validObservationsCount: number;
  unavailableObservationsCount: number;
  obstructedObservationsCount: number;
  excludedObservationsCount: number;
  insufficientEvidenceCount: number;
  conflictingObservationCount: number;
  unresolvedTotalCount: number;
  methodDisagreementCount: number;
  strata: BenchmarkStrataCounts;
  stratumBreakdown: StratumBreakdownRow[];
  deduplication: BenchmarkDeduplicationSummary;
  allExecutedView: ObservationReportingView;
  uniqueOnlyView: ObservationReportingView;
  labelIndependenceAudit: LabelIndependenceAudit;
  evaluationLimitations: string[];
  observationAvailabilityRate: RateMetric;
  testCompletionRate: RateMetric;
  methodA: MethodMetrics;
  methodB: MethodMetrics;
  scenarioBreakdown: ScenarioBreakdownRow[];
  seedBreakdown: SeedBreakdownRow[];
  cases: BenchmarkCase[];
  failureCases: BenchmarkCase[];
}

/**
 * Deterministic Mulberry32 PRNG for reproducible benchmark generation.
 */
export function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function formatRate(numerator: number, denominator: number): RateMetric {
  if (denominator <= 0) {
    return {
      numerator,
      denominator,
      percent: null,
      display: `N/A (${numerator}/0)`,
    };
  }
  const percent = Math.round((numerator / denominator) * 1000) / 10;
  return {
    numerator,
    denominator,
    percent,
    display: `${percent.toFixed(1)}% (${numerator}/${denominator})`,
  };
}

/**
 * Method A: Simple Brightness-Only Baseline.
 * Label-blind: inspects ONLY TelemetryFrame brightness & availability,
 * ignoring 2D angular displacement, QPD centroid, and obstruction nuance.
 */
export function evaluateBrightnessBaseline(frame: TelemetryFrame): BaselineEvaluation {
  const t = Number.isFinite(frame.tSec) ? frame.tSec : 0;

  if (
    !frame.observationAvailable ||
    frame.relativeBrightnessPct === null ||
    !Number.isFinite(frame.relativeBrightnessPct) ||
    frame.relativeBrightnessPct < 0 ||
    frame.relativeBrightnessPct > 100
  ) {
    return {
      timestampSec: t,
      decisionState: 'NO DATA',
      recommendationTitle: 'Hold — Brightness Stream Unavailable',
      reason: 'Brightness readout is missing or outside valid 0–100% bounds.',
      supportingObservations: [`Timestamp: ${t.toFixed(1)} s`, 'Brightness: UNAVAILABLE'],
      missingEvidence: [
        'Relative brightness (%)',
        'No 2D marker, QPD centroid, or channel obstruction model used by Baseline A',
      ],
    };
  }

  const b = frame.relativeBrightnessPct;
  if (b < 55) {
    return {
      timestampSec: t,
      decisionState: 'CORRECTION SUGGESTED',
      recommendationTitle: 'Trigger Blind Steering Trim (Low Brightness)',
      reason: `Relative brightness (${b.toFixed(1)}%) dropped below the 55% baseline threshold; simple brightness-only logic assumes misalignment.`,
      supportingObservations: [`Relative brightness: ${b.toFixed(1)}% (< 55%)`],
      missingEvidence: [
        'Ignores 2D marker offset & QPD centroid',
        'Does not distinguish source attenuation or obstruction from pointing shift',
      ],
    };
  }

  return {
    timestampSec: t,
    decisionState: 'HOLD',
    recommendationTitle: 'Hold Pose (Brightness Above Threshold)',
    reason: `Relative brightness (${b.toFixed(1)}%) meets the >= 55% threshold; baseline assumes alignment is acceptable.`,
    supportingObservations: [`Relative brightness: ${b.toFixed(1)}% (>= 55%)`],
    missingEvidence: [
      'Ignores 2D marker offset & QPD centroid',
      'Cannot detect angular displacement while brightness remains >= 55%',
    ],
  };
}

/**
 * Isolated ground-truth oracle used ONLY by the benchmark scorer after both
 * label-blind methods have already produced their recommendations.
 */
function deriveExpectedGroundTruth(frame: TelemetryFrame): {
  expectedInterpretation: DecisionState;
  expectedShiftPresent: boolean;
} {
  const validNum =
    Number.isFinite(frame.pitchErrUrad) &&
    Number.isFinite(frame.yawErrUrad) &&
    Number.isFinite(frame.totalAngularErrUrad) &&
    Number.isFinite(frame.rxPowerDbm);

  if (!validNum || !frame.observationAvailable || frame.relativeBrightnessPct === null || frame.markerObservationUrad === null) {
    if (frame.obstructionActive) {
      return { expectedInterpretation: 'INSPECT', expectedShiftPresent: false };
    }
    return { expectedInterpretation: 'NO DATA', expectedShiftPresent: false };
  }

  if (frame.obstructionActive) {
    return { expectedInterpretation: 'INSPECT', expectedShiftPresent: false };
  }

  const b = frame.relativeBrightnessPct;
  const totalErr = frame.totalAngularErrUrad;
  const powerMismatch = b >= 75 && frame.rxPowerDbm <= -31.0 && totalErr < 150;
  const axisMismatch = Math.abs(frame.markerObservationUrad) < 20 && totalErr >= 85;
  const severeScint = frame.scintillationIndex >= 0.35 && b >= 65;

  if (powerMismatch || axisMismatch || severeScint || !frame.dataValid || b < 15) {
    return { expectedInterpretation: 'INSPECT', expectedShiftPresent: false };
  }

  if (totalErr >= 35) {
    const expectedState: DecisionState = b < 55 && totalErr < 65 ? 'VERIFY' : 'CORRECTION SUGGESTED';
    return { expectedInterpretation: expectedState, expectedShiftPresent: true };
  }

  if (b < 55) {
    return { expectedInterpretation: 'VERIFY', expectedShiftPresent: false };
  }

  return { expectedInterpretation: 'HOLD', expectedShiftPresent: false };
}

function buildDisagreementReason(
  frame: TelemetryFrame,
  expected: DecisionState,
  methodA: BaselineEvaluation,
  methodB: DecisionEvaluation,
): string {
  if (methodA.decisionState !== expected && methodB.decisionState === expected) {
    if (frame.obstructionActive) {
      return `Method A treated 0% obstructed brightness as a pointing error, whereas Method B issued INSPECT (${methodB.evidenceState}): ${methodB.reason}`;
    }
    if (methodB.decisionState === 'INSPECT') {
      return `Method A triggered a blind correction (< 55% brightness), whereas Method B issued INSPECT (${methodB.evidenceState}): ${methodB.reason}`;
    }
    if (methodB.decisionState === 'VERIFY') {
      return `Method A issued a false correction on reduced brightness despite aligned 2D geometry, whereas Method B issued VERIFY: ${methodB.reason}`;
    }
    if (methodB.decisionState === 'CORRECTION SUGGESTED' && frame.totalAngularErrUrad >= 35) {
      return `Method A missed the angular marker displacement because brightness stayed >= 55%; Method B issued CORRECTION SUGGESTED: ${methodB.reason}`;
    }
    return `Method A output ${methodA.decisionState} instead of ${expected}; Method B matched expected ${expected}: ${methodB.reason}`;
  }

  if (methodB.decisionState !== expected) {
    return `Method B output ${methodB.decisionState} (${methodB.evidenceState}) vs expected ${expected}: ${methodB.reason}`;
  }

  if (methodB.decisionState === 'INSPECT' || methodB.decisionState === 'VERIFY' || methodB.decisionState === 'NO DATA') {
    return `Uncertain or degraded observation state (${methodB.decisionState} · ${methodB.evidenceState}): ${methodB.reason}`;
  }

  return 'Both methods matched expected synthetic interpretation.';
}

/**
 * Mutually exclusive observation eligibility classifier.
 * Only 'valid' observations (available, unobstructed, finite) enter shift/non-shift
 * false-correction and missed-shift denominators.
 */
export function classifyObservationStratum(frame: TelemetryFrame): ObservationStratum {
  const finiteNumbers =
    Number.isFinite(frame.pitchErrUrad) &&
    Number.isFinite(frame.yawErrUrad) &&
    Number.isFinite(frame.totalAngularErrUrad) &&
    Number.isFinite(frame.rxPowerDbm);

  if (!finiteNumbers || !frame.observationAvailable || frame.relativeBrightnessPct === null) {
    return 'unavailable';
  }
  if (frame.obstructionActive || frame.markerObservationUrad === null) {
    return 'obstructed';
  }
  return 'valid';
}

function normNum(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Object.is(v, -0) ? 0 : v;
}

/**
 * Canonical serialization of an observation frame independent of case ID,
 * experiment ID, or seed metadata. Used to detect exact cross-seed repeats.
 */
export function canonicalFrameSignature(frame: TelemetryFrame): string {
  return JSON.stringify([
    normNum(frame.tSec),
    normNum(frame.pitchErrUrad),
    normNum(frame.yawErrUrad),
    normNum(frame.totalAngularErrUrad),
    normNum(frame.fsmPitchCmdUrad),
    normNum(frame.fsmYawCmdUrad),
    normNum(frame.qpdOffsetXUm),
    normNum(frame.qpdOffsetYUm),
    normNum(frame.rxPowerDbm),
    normNum(frame.scintillationIndex),
    frame.trackingState,
    frame.dataValid,
    normNum(frame.relativeBrightnessPct),
    normNum(frame.markerObservationUrad),
    normNum(frame.expectedBrightnessPct),
    normNum(frame.expectedMarkerUrad),
    frame.obstructionActive,
    frame.observationAvailable,
  ]);
}

function fnv1aHash32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `FRM-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

function isUncertaintyDecision(state: DecisionState): boolean {
  return state === 'INSPECT' || state === 'VERIFY' || state === 'NO DATA';
}

function evaluateCase(
  caseId: string,
  experimentId: string,
  experimentName: string,
  seed: number,
  scenario: ScenarioType,
  scenarioLabel: string,
  frame: TelemetryFrame,
  project: OpticalProject,
): BenchmarkCase {
  // Pass identical frame copy stripped of scenario metadata to both methods
  const blindFrameCopy: TelemetryFrame = { ...frame };
  const methodA = evaluateBrightnessBaseline(blindFrameCopy);
  const methodB = evaluateDecision(blindFrameCopy, project);

  const stratum = classifyObservationStratum(frame);
  const { expectedInterpretation, expectedShiftPresent } = deriveExpectedGroundTruth(frame);
  const methodACorrect = methodA.decisionState === expectedInterpretation;
  const methodBCorrect = methodB.decisionState === expectedInterpretation;
  const methodsDisagree = methodA.decisionState !== methodB.decisionState;
  const canonicalFrameHash = fnv1aHash32(canonicalFrameSignature(blindFrameCopy));

  const isFailureOrUncertain =
    !methodACorrect ||
    !methodBCorrect ||
    isUncertaintyDecision(methodB.decisionState);

  return {
    caseId,
    experimentId,
    experimentName,
    seed,
    scenario,
    scenarioLabel,
    timestampSec: frame.tSec,
    frame: blindFrameCopy,
    canonicalFrameHash,
    isDuplicateObservation: false,
    duplicateOfCaseId: null,
    stratum,
    expectedInterpretation,
    expectedShiftPresent,
    methodA,
    methodB,
    methodACorrect,
    methodBCorrect,
    methodsDisagree,
    isFailureOrUncertain,
    disagreementReason: buildDisagreementReason(frame, expectedInterpretation, methodA, methodB),
  };
}

function computeMethodMetrics(
  cases: BenchmarkCase[],
  getState: (c: BenchmarkCase) => DecisionState,
  getCorrect: (c: BenchmarkCase) => boolean,
): MethodMetrics {
  // Strictly exclude unavailable & obstructed cases from shift/non-shift decision rates
  const validCases = cases.filter((c) => c.stratum === 'valid');
  const validNoShiftCases = validCases.filter((c) => !c.expectedShiftPresent);
  const falseCorrections = validNoShiftCases.filter(
    (c) => getState(c) === 'CORRECTION SUGGESTED',
  ).length;

  const validShiftCases = validCases.filter((c) => c.expectedShiftPresent);
  const missedShifts = validShiftCases.filter((c) => {
    const st = getState(c);
    return st !== 'CORRECTION SUGGESTED' && st !== 'VERIFY';
  }).length;

  const unresolved = cases.filter((c) => isUncertaintyDecision(getState(c))).length;
  const exactMatches = cases.filter(getCorrect).length;
  const validExactMatches = validCases.filter(getCorrect).length;
  const incorrectRecommendationsCount = cases.filter((c) => !getCorrect(c)).length;
  const correctUncertaintyCount = cases.filter(
    (c) => getCorrect(c) && isUncertaintyDecision(c.expectedInterpretation),
  ).length;

  return {
    falseCorrectionRate: formatRate(falseCorrections, validNoShiftCases.length),
    missedShiftRate: formatRate(missedShifts, validShiftCases.length),
    unresolvedCases: formatRate(unresolved, cases.length),
    exactMatchRate: formatRate(exactMatches, cases.length),
    validExactMatchRate: formatRate(validExactMatches, validCases.length),
    incorrectRecommendationsCount,
    correctUncertaintyCount,
  };
}

function buildStratumRow(
  stratum: StratumBreakdownRow['stratum'],
  label: string,
  subset: BenchmarkCase[],
  eligibilityNote: string,
): StratumBreakdownRow {
  return {
    stratum,
    label,
    caseCount: subset.length,
    methodACorrect: subset.filter((c) => c.methodACorrect).length,
    methodBCorrect: subset.filter((c) => c.methodBCorrect).length,
    methodAIncorrect: subset.filter((c) => !c.methodACorrect).length,
    methodBIncorrect: subset.filter((c) => !c.methodBCorrect).length,
    methodACorrectUncertainty: subset.filter(
      (c) => c.methodACorrect && isUncertaintyDecision(c.expectedInterpretation),
    ).length,
    methodBCorrectUncertainty: subset.filter(
      (c) => c.methodBCorrect && isUncertaintyDecision(c.expectedInterpretation),
    ).length,
    methodDisagreements: subset.filter((c) => c.methodsDisagree).length,
    methodBUnresolved: subset.filter((c) => isUncertaintyDecision(c.methodB.decisionState)).length,
    eligibilityNote,
  };
}

function buildReportingView(
  viewKey: 'all' | 'unique',
  label: string,
  slice: BenchmarkCase[],
): ObservationReportingView {
  const validSubset = slice.filter((c) => c.stratum === 'valid');
  const unavailableSubset = slice.filter((c) => c.stratum === 'unavailable');
  const obstructedSubset = slice.filter((c) => c.stratum === 'obstructed');
  const availableStreamsCount = slice.filter((c) => c.stratum !== 'unavailable').length;

  const availabilityRate = formatRate(availableStreamsCount, slice.length);
  return {
    viewKey,
    label,
    sampleSize: slice.length,
    availableStreamsCount,
    validCount: validSubset.length,
    excludedCount: unavailableSubset.length + obstructedSubset.length,
    unavailableCount: unavailableSubset.length,
    obstructedCount: obstructedSubset.length,
    insufficientEvidenceCount: slice.filter(
      (c) => c.methodB.evidenceState === 'Insufficient data',
    ).length,
    conflictingObservationCount: slice.filter(
      (c) => c.methodB.evidenceState === 'Conflicting observations',
    ).length,
    unresolvedTotalCount: slice.filter((c) => isUncertaintyDecision(c.methodB.decisionState))
      .length,
    methodDisagreementCount: slice.filter((c) => c.methodsDisagree).length,
    observationAvailabilityRate: availabilityRate,
    testCompletionRate: availabilityRate,
    methodA: computeMethodMetrics(
      slice,
      (c) => c.methodA.decisionState,
      (c) => c.methodACorrect,
    ),
    methodB: computeMethodMetrics(
      slice,
      (c) => c.methodB.decisionState,
      (c) => c.methodBCorrect,
    ),
    stratumBreakdown: [
      buildStratumRow(
        'all',
        `All ${viewKey === 'unique' ? 'Unique' : 'Executed'} Cases`,
        slice,
        'Includes valid, unavailable, and obstructed streams; rate columns exclude unavailable & obstructed.',
      ),
      buildStratumRow(
        'valid',
        'Valid Observations Only',
        validSubset,
        'Eligible unobstructed & finite observations used for False Correction and Missed Shift denominators.',
      ),
      buildStratumRow(
        'unavailable',
        'Unavailable Observations',
        unavailableSubset,
        'Missing stream or non-finite inputs; excluded from valid-only shift denominators; expected behavior is NO DATA.',
      ),
      buildStratumRow(
        'obstructed',
        'Obstructed Observations',
        obstructedSubset,
        'Available stream with blocked path; excluded from valid-only shift denominators; expected behavior is INSPECT.',
      ),
    ],
  };
}

export function resolveSeedList(config: BenchmarkConfig): number[] {
  if (config.seeds && config.seeds.length > 0) {
    return config.seeds;
  }
  if (config.mode === 'multi-seed') {
    return [...DEFAULT_MULTI_SEEDS];
  }
  return [config.seed];
}

export function runBenchmarkSuite(
  config: BenchmarkConfig,
  experiments: ExperimentRecord[],
  project: OpticalProject,
  executedAtIso = new Date().toISOString(),
): BenchmarkRunResult {
  const seedsExecuted = resolveSeedList(config);
  const isMultiSeed = seedsExecuted.length > 1;
  const rawCases: BenchmarkCase[] = [];

  if (config.mode === 'single' || config.mode === 'multi') {
    const targetIds =
      config.mode === 'single'
        ? [config.selectedExperimentIds[0] ?? experiments[0]?.id]
        : config.selectedExperimentIds;

    const chosen = experiments.filter((e) => targetIds.includes(e.id));
    const list = chosen.length > 0 ? chosen : experiments.slice(0, 1);

    for (const exp of list) {
      const scenDef = EDUCATIONAL_SCENARIOS.find((s) => s.id === exp.profile.scenario);
      const scenLabel = scenDef?.label ?? exp.profile.scenario;
      // Sample 4 representative timestamps across the experiment (baseline, onset, mid, late)
      const len = exp.frames.length;
      const sampleIndices = [
        Math.min(len - 1, 5),
        Math.min(len - 1, Math.round(exp.profile.onsetSec / 0.2) + 4),
        Math.min(len - 1, Math.floor(len * 0.5)),
        Math.min(len - 1, Math.floor(len * 0.85)),
      ];
      const uniqueIndices = Array.from(new Set(sampleIndices));
      uniqueIndices.forEach((idx, sIdx) => {
        const frame = exp.frames[idx];
        rawCases.push(
          evaluateCase(
            `${exp.id}-S${sIdx + 1}`,
            exp.id,
            exp.name,
            config.seed,
            exp.profile.scenario,
            scenLabel,
            frame,
            project,
          ),
        );
      });
    }
  } else {
    // Reproducible single-seed batch, randomized-blind batch, or multi-seed suite
    const total = Math.max(1, Math.min(40, config.batchSize));
    const pool = [...EDUCATIONAL_SCENARIOS];

    for (const currentSeed of seedsExecuted) {
      const rng = createSeededRng(currentSeed);

      for (let i = 0; i < total; i++) {
        const scen =
          config.mode === 'randomized-blind'
            ? pool[Math.floor(rng() * pool.length)]
            : pool[i % pool.length];

        // Deterministic seeded variation of synthetic parameters
        const jitterBright = Math.round((rng() - 0.5) * 16);
        const jitterMarker = Math.round((rng() - 0.5) * 45);
        const profile = {
          ...scen.defaults,
          relativeBrightnessPct: Math.max(
            10,
            Math.min(100, scen.defaults.relativeBrightnessPct + jitterBright),
          ),
          markerPositionUrad: Math.max(
            -260,
            Math.min(260, scen.defaults.markerPositionUrad + jitterMarker),
          ),
        };

        const { frames } = generateSyntheticTelemetry(profile, project);
        const targetTime =
          scen.id === 'temporary-obstruction'
            ? 8.4
            : scen.id === 'missing-observation'
              ? 10.4
              : scen.id === 'reduced-brightness'
                ? 12.0
                : scen.id === 'marker-displacement'
                  ? 7.2
                  : 4.0 + Math.floor(rng() * 12) * 0.5;

        let frame =
          frames.find((f) => f.tSec >= targetTime) ?? frames[Math.floor(frames.length / 2)];

        // Inject deterministic synthetic conflict case on ~15% of batch items to test Conflicting observations
        if (i > 0 && i % 7 === 0 && scen.id === 'stable-observation') {
          frame = {
            ...frame,
            relativeBrightnessPct: 86,
            rxPowerDbm: -33.2,
            scintillationIndex: 0.42,
          };
        }

        const baseId = `BM-${String(i + 1).padStart(3, '0')}`;
        const caseId = isMultiSeed ? `S${currentSeed}-${baseId}` : baseId;
        rawCases.push(
          evaluateCase(
            caseId,
            `SYNTH-SEED-${currentSeed}-${i + 1}`,
            config.mode === 'randomized-blind'
              ? `Blind Case #${i + 1}`
              : `${scen.label} (Seed ${currentSeed})`,
            currentSeed,
            scen.id,
            scen.label,
            frame,
            project,
          ),
        );
      }
    }
  }

  // Canonical observation deduplication independent of caseId, experimentId, or seed
  const firstSeenBySig = new Map<string, BenchmarkCase>();
  const duplicateGroupHashes = new Set<string>();
  const repeatedPairs: DuplicateObservationPair[] = [];

  const cases: BenchmarkCase[] = rawCases.map((c) => {
    const sig = canonicalFrameSignature(c.frame);
    const first = firstSeenBySig.get(sig);
    if (first) {
      duplicateGroupHashes.add(c.canonicalFrameHash);
      repeatedPairs.push({
        duplicateCaseId: c.caseId,
        duplicateSeed: c.seed,
        firstCaseId: first.caseId,
        firstSeed: first.seed,
        scenarioLabel: c.scenarioLabel,
        stratum: c.stratum,
        canonicalFrameHash: c.canonicalFrameHash,
      });
      return {
        ...c,
        isDuplicateObservation: true,
        duplicateOfCaseId: first.caseId,
      };
    }
    firstSeenBySig.set(sig, c);
    return c;
  });

  const uniqueCases = cases.filter((c) => !c.isDuplicateObservation);
  const allExecutedView = buildReportingView('all', 'All Executed Observations', cases);
  const uniqueOnlyView = buildReportingView('unique', 'Unique Observations Only', uniqueCases);

  const deduplication: BenchmarkDeduplicationSummary = {
    totalExecutedCases: cases.length,
    uniqueObservationFrames: uniqueCases.length,
    repeatedObservations: repeatedPairs.length,
    duplicateGroupsCount: duplicateGroupHashes.size,
    validUniqueObservations: uniqueOnlyView.validCount,
    excludedUniqueObservations: uniqueOnlyView.excludedCount,
    unavailableUniqueObservations: uniqueOnlyView.unavailableCount,
    obstructedUniqueObservations: uniqueOnlyView.obstructedCount,
    repeatedPairs,
  };

  const validSubset = cases.filter((c) => c.stratum === 'valid');
  const unavailableSubset = cases.filter((c) => c.stratum === 'unavailable');
  const obstructedSubset = cases.filter((c) => c.stratum === 'obstructed');
  const availableStreamsCount = allExecutedView.availableStreamsCount;
  const validObservationsCount = validSubset.length;
  const unavailableObservationsCount = unavailableSubset.length;
  const obstructedObservationsCount = obstructedSubset.length;
  const excludedObservationsCount = unavailableObservationsCount + obstructedObservationsCount;

  const insufficientEvidenceCount = allExecutedView.insufficientEvidenceCount;
  const conflictingObservationCount = allExecutedView.conflictingObservationCount;
  const methodDisagreementCount = allExecutedView.methodDisagreementCount;
  const unresolvedTotalCount = allExecutedView.unresolvedTotalCount;

  const strata: BenchmarkStrataCounts = {
    allCases: cases.length,
    availableStreams: availableStreamsCount,
    validObservations: validObservationsCount,
    unavailableObservations: unavailableObservationsCount,
    obstructedObservations: obstructedObservationsCount,
    excludedObservations: excludedObservationsCount,
    methodDisagreements: methodDisagreementCount,
  };

  const labelIndependenceAudit: LabelIndependenceAudit = {
    outputsIsolatedFromOracle: true,
    scenarioLabelsIsolatedFromMethods: true,
    oracleSharesThresholdsWithMethodB: true,
    auditSummary:
      'Method A and Method B receive identical blind TelemetryFrame copies without scenario or expected labels, and deriveExpectedGroundTruth reads zero outputs from Method A/B. Caveat: deriveExpectedGroundTruth shares the same geometric/conflict/margin thresholds as Method B, so exact-label agreement measures rule self-consistency rather than empirical ground truth.',
    physicalValidationStatus:
      'NOT PHYSICALLY VALIDATED — Synthetic rule evaluation and conservative uncertainty responses do not establish physical optical link performance.',
  };

  const evaluationLimitations: string[] = [
    `Cross-seed canonical frame check found ${deduplication.repeatedObservations} repeated observation(s) across ${seedsExecuted.length} seed(s) (${deduplication.uniqueObservationFrames} unique frames / ${deduplication.totalExecutedCases} total cases).`,
    labelIndependenceAudit.auditSummary,
    'Correct uncertainty responses (INSPECT / VERIFY / NO DATA) verify conservative deferral under synthetic degradation and are not measured communication recovery rates.',
    labelIndependenceAudit.physicalValidationStatus,
  ];

  const scenarioBreakdown: ScenarioBreakdownRow[] = EDUCATIONAL_SCENARIOS.map((scen) => {
    const group = cases.filter((c) => c.scenario === scen.id);
    const groupValid = group.filter((c) => c.stratum === 'valid');
    const groupValidNoShift = groupValid.filter((c) => !c.expectedShiftPresent);
    const groupValidShift = groupValid.filter((c) => c.expectedShiftPresent);
    return {
      scenario: scen.id,
      label: scen.label,
      totalCases: group.length,
      validCases: groupValid.length,
      excludedCases: group.length - groupValid.length,
      methodACorrect: group.filter((c) => c.methodACorrect).length,
      methodBCorrect: group.filter((c) => c.methodBCorrect).length,
      methodAFalseCorrections: groupValidNoShift.filter(
        (c) => c.methodA.decisionState === 'CORRECTION SUGGESTED',
      ).length,
      methodBFalseCorrections: groupValidNoShift.filter(
        (c) => c.methodB.decisionState === 'CORRECTION SUGGESTED',
      ).length,
      methodAMissedShifts: groupValidShift.filter(
        (c) =>
          c.methodA.decisionState !== 'CORRECTION SUGGESTED' &&
          c.methodA.decisionState !== 'VERIFY',
      ).length,
      methodBMissedShifts: groupValidShift.filter(
        (c) =>
          c.methodB.decisionState !== 'CORRECTION SUGGESTED' &&
          c.methodB.decisionState !== 'VERIFY',
      ).length,
      methodDisagreements: group.filter((c) => c.methodsDisagree).length,
      unresolvedCases: group.filter((c) => isUncertaintyDecision(c.methodB.decisionState)).length,
    };
  }).filter((row) => row.totalCases > 0);

  const seedBreakdown: SeedBreakdownRow[] = seedsExecuted.map((s) => {
    const sCases = cases.filter((c) => c.seed === s);
    const sUnique = sCases.filter((c) => !c.isDuplicateObservation).length;
    const sRepeated = sCases.length - sUnique;
    const sValid = sCases.filter((c) => c.stratum === 'valid').length;
    const sUnavail = sCases.filter((c) => c.stratum === 'unavailable').length;
    const sObstr = sCases.filter((c) => c.stratum === 'obstructed').length;
    const sAvail = sCases.filter((c) => c.stratum !== 'unavailable').length;
    return {
      seed: s,
      totalCases: sCases.length,
      uniqueFrames: sUnique,
      repeatedObservations: sRepeated,
      validObservations: sValid,
      unavailableObservations: sUnavail,
      obstructedObservations: sObstr,
      excludedObservations: sUnavail + sObstr,
      observationAvailabilityRate: formatRate(sAvail, sCases.length),
      methodAAgreement: formatRate(
        sCases.filter((c) => c.methodACorrect).length,
        sCases.length,
      ),
      methodBAgreement: formatRate(
        sCases.filter((c) => c.methodBCorrect).length,
        sCases.length,
      ),
      methodDisagreements: sCases.filter((c) => c.methodsDisagree).length,
      unresolvedResponses: sCases.filter((c) =>
        isUncertaintyDecision(c.methodB.decisionState),
      ).length,
    };
  });

  const slugSeed =
    seedsExecuted.length > 1
      ? seedsExecuted.every((s, idx) => idx === 0 || s === seedsExecuted[idx - 1] + 1)
        ? `SEEDS-${seedsExecuted[0]}-${seedsExecuted[seedsExecuted.length - 1]}`
        : `SEEDS-${seedsExecuted.slice(0, 4).join('-')}`
      : `SEED-${seedsExecuted[0] ?? config.seed}`;
  const runDigest = fnv1aHash32(
    `${executedAtIso}|${config.mode}|${seedsExecuted.join(',')}|${cases.length}|${deduplication.uniqueObservationFrames}`,
  ).slice(4, 10);
  const runId = `BM-${slugSeed}-${runDigest}`;

  return {
    runId,
    config,
    executedAtIso,
    ruleVersion: BENCHMARK_RULE_VERSION,
    datasetDescription: `Synthetic FSO educational dataset (${project.code}, ${project.linkSpanKm} km, ${project.wavelengthNm} nm). Simulation-only; no physical hardware telemetry.`,
    evaluationUnit: 'Valid unobstructed synthetic frames (for shift/non-shift rates)',
    seedsExecuted,
    seedCount: seedsExecuted.length,
    sampleSize: cases.length,
    totalExperiments: cases.length,
    availableStreamsCount,
    validObservationsCount,
    unavailableObservationsCount,
    obstructedObservationsCount,
    excludedObservationsCount,
    insufficientEvidenceCount,
    conflictingObservationCount,
    unresolvedTotalCount,
    methodDisagreementCount,
    strata,
    stratumBreakdown: allExecutedView.stratumBreakdown,
    deduplication,
    allExecutedView,
    uniqueOnlyView,
    labelIndependenceAudit,
    evaluationLimitations,
    observationAvailabilityRate: allExecutedView.observationAvailabilityRate,
    testCompletionRate: allExecutedView.testCompletionRate,
    methodA: allExecutedView.methodA,
    methodB: allExecutedView.methodB,
    scenarioBreakdown,
    seedBreakdown,
    cases,
    failureCases: cases.filter((c) => c.isFailureOrUncertain),
  };
}

function csvCell(v: string | number | boolean | null): string {
  if (v === null || v === undefined) return 'UNAVAILABLE';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function formatBenchmarkExportSlug(result: BenchmarkRunResult): string {
  const seeds = result.seedsExecuted;
  if (seeds.length > 1) {
    const isContiguous = seeds.every((s, idx) => idx === 0 || s === seeds[idx - 1] + 1);
    if (isContiguous) {
      return `seeds-${seeds[0]}-${seeds[seeds.length - 1]}`;
    }
    return `seeds-${seeds.slice(0, 6).join('-')}${seeds.length > 6 ? '-etc' : ''}`;
  }
  return `seed-${seeds[0] ?? result.config.seed}`;
}

export function exportBenchmarkCsv(result: BenchmarkRunResult): string {
  const header = [
    `# OptiAlign Phase 4 Synthetic Benchmark Export`,
    `# Benchmark Run ID: ${result.runId}`,
    `# Provenance: SYNTHETIC_BENCHMARK_ONLY (Not real-world hardware validation)`,
    `# Benchmark Mode: ${result.config.mode}`,
    `# Random Seed: ${result.config.seed}`,
    `# Benchmark Seeds Executed (${result.seedCount}): ${result.seedsExecuted.join(' ')}`,
    `# Rule Version: ${result.ruleVersion}`,
    `# Test Date: ${result.executedAtIso}`,
    `# Synthetic Dataset Source: ${result.datasetDescription}`,
    `# Evaluation Unit: ${result.evaluationUnit}`,
    `# Total Executed Cases (All View): ${result.deduplication.totalExecutedCases}`,
    `# Unique Observation Frames (Unique-Only View): ${result.deduplication.uniqueObservationFrames}`,
    `# Repeated Observations Across/Within Seeds: ${result.deduplication.repeatedObservations}`,
    `# Sample Size (All Cases N): ${result.sampleSize}`,
    `# Available Streams: ${result.availableStreamsCount}`,
    `# Valid Observations Only (All / Unique): ${result.validObservationsCount} / ${result.uniqueOnlyView.validCount}`,
    `# Unavailable Observations (Excluded All / Unique): ${result.unavailableObservationsCount} / ${result.uniqueOnlyView.unavailableCount}`,
    `# Obstructed Observations (Excluded All / Unique): ${result.obstructedObservationsCount} / ${result.uniqueOnlyView.obstructedCount}`,
    `# Total Excluded Observations (All / Unique): ${result.excludedObservationsCount} / ${result.uniqueOnlyView.excludedCount}`,
    `# Method Disagreements: ${result.methodDisagreementCount}`,
    `# Unresolved Cases (Method B INSPECT/VERIFY/NO DATA): ${result.unresolvedTotalCount}`,
    `# Method A False Correction Rate (Valid Only - All Executed): ${result.methodA.falseCorrectionRate.display}`,
    `# Method B False Correction Rate (Valid Only - All Executed): ${result.methodB.falseCorrectionRate.display}`,
    `# Method A False Correction Rate (Valid Only - Unique Only): ${result.uniqueOnlyView.methodA.falseCorrectionRate.display}`,
    `# Method B False Correction Rate (Valid Only - Unique Only): ${result.uniqueOnlyView.methodB.falseCorrectionRate.display}`,
    `# Method A Missed Shift Rate (Valid Only - All Executed): ${result.methodA.missedShiftRate.display}`,
    `# Method B Missed Shift Rate (Valid Only - All Executed): ${result.methodB.missedShiftRate.display}`,
    `# Method A Missed Shift Rate (Valid Only - Unique Only): ${result.uniqueOnlyView.methodA.missedShiftRate.display}`,
    `# Method B Missed Shift Rate (Valid Only - Unique Only): ${result.uniqueOnlyView.methodB.missedShiftRate.display}`,
    `# Method A Incorrect Recommendations / Correct Uncertainty: ${result.methodA.incorrectRecommendationsCount} / ${result.methodA.correctUncertaintyCount}`,
    `# Method B Incorrect Recommendations / Correct Uncertainty: ${result.methodB.incorrectRecommendationsCount} / ${result.methodB.correctUncertaintyCount}`,
    `# Observation Availability Rate (Available Streams): ${result.observationAvailabilityRate.display}`,
    `# Label Independence Audit: ${result.labelIndependenceAudit.auditSummary}`,
    `# Physical Validation Status: ${result.labelIndependenceAudit.physicalValidationStatus}`,
    `# Zero-Error Small-Sample Caveat: 0 errors in a small synthetic sample does NOT claim universal accuracy or field reliability.`,
  ];

  const cols = [
    'case_id',
    'seed',
    'experiment_id',
    'scenario',
    'stratum',
    'canonical_frame_hash',
    'is_duplicate_observation',
    'duplicate_of_case_id',
    'timestamp_s',
    'relative_brightness_pct',
    'marker_observation_urad',
    'total_offset_urad',
    'expected_interpretation',
    'method_a_decision',
    'method_a_correct',
    'method_b_decision',
    'method_b_evidence',
    'method_b_correct',
    'methods_disagree',
    'disagreement_reason',
  ];

  const rows = result.cases.map((c) =>
    [
      c.caseId,
      c.seed,
      c.experimentId,
      c.scenarioLabel,
      c.stratum,
      c.canonicalFrameHash,
      c.isDuplicateObservation,
      c.duplicateOfCaseId ?? 'NONE',
      c.timestampSec.toFixed(1),
      c.frame.relativeBrightnessPct !== null ? c.frame.relativeBrightnessPct.toFixed(1) : null,
      c.frame.markerObservationUrad !== null ? c.frame.markerObservationUrad.toFixed(1) : null,
      c.frame.totalAngularErrUrad.toFixed(1),
      c.expectedInterpretation,
      c.methodA.decisionState,
      c.methodACorrect,
      c.methodB.decisionState,
      c.methodB.evidenceState,
      c.methodBCorrect,
      c.methodsDisagree,
      c.disagreementReason,
    ]
      .map(csvCell)
      .join(','),
  );

  return [...header, cols.join(','), ...rows].join('\r\n');
}

export function exportBenchmarkJson(result: BenchmarkRunResult): string {
  return JSON.stringify(
    {
      schema: 'optialign.synthetic.benchmark.v1',
      runId: result.runId,
      provenance: 'SYNTHETIC_BENCHMARK_ONLY',
      disclaimer:
        'All observations, metrics, and comparisons are generated from synthetic educational datasets. Not physical field validation.',
      config: result.config,
      executedAtIso: result.executedAtIso,
      ruleVersion: result.ruleVersion,
      seedsExecuted: result.seedsExecuted,
      seedCount: result.seedCount,
      syntheticDatasetSource: result.datasetDescription,
      evaluationUnit: result.evaluationUnit,
      sampleSize: result.sampleSize,
      excludedObservationsCount: result.excludedObservationsCount,
      unresolvedCasesCount: result.unresolvedTotalCount,
      observationAvailabilityRate: result.observationAvailabilityRate,
      deduplication: result.deduplication,
      allExecutedView: result.allExecutedView,
      uniqueOnlyView: result.uniqueOnlyView,
      labelIndependenceAudit: result.labelIndependenceAudit,
      evaluationLimitations: result.evaluationLimitations,
      smallSampleNote:
        'Zero errors in a small synthetic sample reflects only tested synthetic rules and does not claim universal accuracy or hardware validation.',
      datasetDescription: result.datasetDescription,
      summary: {
        seedCount: result.seedCount,
        seedsExecuted: result.seedsExecuted,
        sampleSize: result.sampleSize,
        totalExperiments: result.totalExperiments,
        availableStreamsCount: result.availableStreamsCount,
        validObservationsCount: result.validObservationsCount,
        unavailableObservationsCount: result.unavailableObservationsCount,
        obstructedObservationsCount: result.obstructedObservationsCount,
        excludedObservationsCount: result.excludedObservationsCount,
        insufficientEvidenceCount: result.insufficientEvidenceCount,
        conflictingObservationCount: result.conflictingObservationCount,
        unresolvedTotalCount: result.unresolvedTotalCount,
        methodDisagreementCount: result.methodDisagreementCount,
        strata: result.strata,
        stratumBreakdown: result.stratumBreakdown,
        deduplication: result.deduplication,
        allExecutedView: result.allExecutedView,
        uniqueOnlyView: result.uniqueOnlyView,
        labelIndependenceAudit: result.labelIndependenceAudit,
        observationAvailabilityRate: result.observationAvailabilityRate,
        testCompletionRate: result.testCompletionRate,
        methodA: result.methodA,
        methodB: result.methodB,
      },
      scenarioBreakdown: result.scenarioBreakdown,
      seedBreakdown: result.seedBreakdown,
      cases: result.cases,
    },
    null,
    2,
  );
}
