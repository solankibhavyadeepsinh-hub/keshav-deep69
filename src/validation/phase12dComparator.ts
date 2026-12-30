import { SYNTHETIC_PROJECTS } from '../data/syntheticExperiments.ts';
import type {
  DecisionEvaluation,
  DecisionState,
  OpticalProject,
  TelemetryFrame,
} from '../types/optialign.ts';
import {
  evaluateDecisionV2,
  METHOD_B_V2_RULE_VERSION,
} from '../utils/decisionEngineV2.ts';
import {
  evaluateDecisionV22,
  evaluateDecisionV22Balanced,
  METHOD_B_V22_BALANCED_RULE_VERSION,
  METHOD_B_V22_BALANCED_THRESHOLDS,
  METHOD_B_V22_FROZEN_THRESHOLDS,
  METHOD_B_V22_RULE_VERSION,
} from '../utils/decisionEngineV22.ts';
import {
  FROZEN_VALIDATION_CONFIG,
  type ValidationScenarioId,
} from './frozenValidationConfig.ts';
import {
  computeMethodValidationMetrics,
  computeWilsonRate,
  createGuardedObservableFrame,
  type MethodValidationMetrics,
  type ValidationRateMetric,
} from './independentValidator.ts';
import {
  deriveIndependentPhysicalOracle,
  generateValidationDataset,
  type LatentPhysicalTruth,
  type PhysicalOracleClass,
} from './latentTruthModel.ts';
import {
  generateAlternativeModelRobustnessSamples,
  hasNonNullNonActionTrim,
  hasNonZeroNonActionTrim,
  type NonActionTrimAudit,
  type RobustnessRegimeId,
} from './v1V2V21Comparator.ts';

function seedRange(start: number, end: number): number[] {
  const out: number[] = [];
  for (let s = start; s <= end; s++) out.push(s);
  return out;
}

/**
 * Exhaustive record of all prior / excluded seeds so Phase 12D evaluation
 * remains strictly isolated from every prior development or validation seed.
 */
export const PHASE12D_EXCLUDED_SEEDS: readonly number[] = [
  ...seedRange(2026, 2030),
  8101,
  8102,
  8201,
  8202,
  ...seedRange(9101, 9105),
  ...seedRange(9201, 9205),
  ...seedRange(9301, 9400),
  ...seedRange(9501, 9505),
  ...seedRange(9601, 9603),
  ...seedRange(9701, 9730),
  ...seedRange(9801, 9850),
];

export const PHASE12D_DEV_STANDARD_SEEDS = [8101, 8102] as const;
export const PHASE12D_DEV_ROBUSTNESS_SEEDS = [8201, 8202] as const;

export const PHASE12D_FRESH_STANDARD_SEEDS = [9901, 9902, 9903, 9904, 9905] as const;
export const PHASE12D_ROBUSTNESS_SEEDS = [9951, 9952, 9953] as const;

export const CONTROL_RULE_VERSION = `${METHOD_B_V2_RULE_VERSION}+v2.1-null-trim-control`;

/**
 * Phase 12D Control: frozen Method B v2 decisions paired with V2.1 non-action null-trim safeguards.
 */
export function evaluateV2SafeTrimControl(
  frame: TelemetryFrame,
  project: OpticalProject,
): DecisionEvaluation {
  const res = evaluateDecisionV2(frame, project);
  if (
    res.decisionState === 'VERIFY' ||
    res.decisionState === 'INSPECT' ||
    res.decisionState === 'NO DATA'
  ) {
    return {
      ...res,
      pitchTrimUrad: null,
      yawTrimUrad: null,
      proposedResidualUrad: null,
    };
  }
  return res;
}

export interface Phase12DMethodSummary {
  metrics: MethodValidationMetrics;
  unsafeHoldRate: ValidationRateMetric;
  totalUnsafeActionRate: ValidationRateMetric;
  trimAudit: NonActionTrimAudit;
}

export interface Phase12DSliceRow {
  key: string;
  label: string;
  totalCases: number;
  control: Phase12DMethodSummary;
  v22Safe65: Phase12DMethodSummary;
  v22Balanced62: Phase12DMethodSummary;
}

export interface Phase12DEvaluatedCaseRow {
  suite: 'fresh-standard' | 'model-shift-robustness';
  caseId: string;
  seed: number;
  regimeOrScenario: string;
  oracleClass: PhysicalOracleClass;
  trueAngularErrUrad: number;
  trueChannelFault: string;
  truePathTransmittance: number;
  obsTotalErrUrad: number;
  obsBrightnessPct: number | null;
  obsRxPowerDbm: number;
  obsScintillation: number;
  controlDecision: DecisionState;
  controlTrimViolation: boolean;
  v22Safe65Decision: DecisionState;
  v22Safe65TrimViolation: boolean;
  v22Balanced62Decision: DecisionState;
  v22Balanced62TrimViolation: boolean;
}

export interface Phase12DComparisonBundle {
  provenanceLabel: string;
  executedAtIso: string;
  ruleVersions: {
    control: string;
    v22Safe65: string;
    v22Balanced62: string;
  };
  v22FrozenThresholds: typeof METHOD_B_V22_FROZEN_THRESHOLDS;
  v22BalancedThresholds: typeof METHOD_B_V22_BALANCED_THRESHOLDS;
  excludedSeedsVerifiedDisjoint: boolean;
  referenceToleranceUrad: number;
  zeroLeakageGuard: {
    proxyGuardedEvaluations: number;
    forbiddenReadAttempts: number;
  };
  devCalibrationSummary: {
    standardSeeds: readonly number[];
    standardCases: number;
    robustnessSeeds: readonly number[];
    robustnessCases: number;
    controlStd: Phase12DMethodSummary;
    v22Safe65Std: Phase12DMethodSummary;
    v22Balanced62Std: Phase12DMethodSummary;
    controlRob: Phase12DMethodSummary;
    v22Safe65Rob: Phase12DMethodSummary;
    v22Balanced62Rob: Phase12DMethodSummary;
  };
  freshStandardSummary: {
    seeds: readonly number[];
    totalCases: number;
    uniqueCaseIds: number;
    duplicateCaseIds: number;
    control: Phase12DMethodSummary;
    v22Safe65: Phase12DMethodSummary;
    v22Balanced62: Phase12DMethodSummary;
    scenarioBreakdown: Phase12DSliceRow[];
  };
  robustnessSummary: {
    seeds: readonly number[];
    totalCases: number;
    uniqueCaseIds: number;
    duplicateCaseIds: number;
    control: Phase12DMethodSummary;
    v22Safe65: Phase12DMethodSummary;
    v22Balanced62: Phase12DMethodSummary;
    regimeBreakdown: Phase12DSliceRow[];
  };
  improvementsSafe65VsControl: string[];
  regressionsSafe65VsControl: string[];
  improvementsBalanced62VsControl: string[];
  regressionsBalanced62VsControl: string[];
  freshStandardCases: Phase12DEvaluatedCaseRow[];
  robustnessCases: Phase12DEvaluatedCaseRow[];
}

function summarizeRecords(
  records: ReadonlyArray<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }>,
): Phase12DMethodSummary {
  const metrics = computeMethodValidationMetrics(
    records.map((r) => ({ oracleClass: r.oracleClass, decision: r.evalRes.decisionState })),
  );

  const unsafeRecords = records.filter(
    (r) =>
      r.oracleClass === 'ABSTAIN_UNSAFE_CHANNEL' ||
      r.oracleClass === 'ABSTAIN_TELEMETRY_ABSENT',
  );
  const unsafeHolds = unsafeRecords.filter((r) => r.evalRes.decisionState === 'HOLD').length;
  const unsafeCorrections = unsafeRecords.filter(
    (r) => r.evalRes.decisionState === 'CORRECTION SUGGESTED',
  ).length;

  const nonActionCases = records.filter(
    (r) =>
      r.evalRes.decisionState === 'VERIFY' ||
      r.evalRes.decisionState === 'INSPECT' ||
      r.evalRes.decisionState === 'NO DATA',
  );
  const nonCorrCases = records.filter(
    (r) => r.evalRes.decisionState !== 'CORRECTION SUGGESTED',
  );

  return {
    metrics,
    unsafeHoldRate: computeWilsonRate(unsafeHolds, unsafeRecords.length),
    totalUnsafeActionRate: computeWilsonRate(unsafeCorrections + unsafeHolds, unsafeRecords.length),
    trimAudit: {
      nonNullNonActionTrimViolations: computeWilsonRate(
        nonActionCases.filter((r) => hasNonNullNonActionTrim(r.evalRes)).length,
        nonActionCases.length,
      ),
      nonzeroNonActionTrimViolations: computeWilsonRate(
        nonCorrCases.filter((r) => hasNonZeroNonActionTrim(r.evalRes)).length,
        nonCorrCases.length,
      ),
    },
  };
}

/**
 * Generates alternative-model robustness samples using the frozen Phase 12C generator
 * while fixing duplicate case IDs via full regime identifiers (`reg.id.toUpperCase()`).
 */
export function generatePhase12DRobustnessSamples(
  seeds: readonly number[],
  focalLengthMm: number,
  casesPerRegimePerSeed = 100,
): Array<{
  regime: RobustnessRegimeId;
  regimeLabel: string;
  truth: LatentPhysicalTruth;
  observedFrame: TelemetryFrame;
}> {
  const base = generateAlternativeModelRobustnessSamples(seeds, focalLengthMm, casesPerRegimePerSeed);
  const counters = new Map<string, number>();

  return base.map((sample) => {
    const key = `${sample.truth.seed}:${sample.regime}`;
    const idx = (counters.get(key) ?? 0) + 1;
    counters.set(key, idx);

    return {
      ...sample,
      truth: {
        ...sample.truth,
        caseId: `ROB-S${sample.truth.seed}-${sample.regime.toUpperCase()}-${String(idx).padStart(3, '0')}`,
      },
    };
  });
}

function compareCandidateVsControl(
  candidateLabel: string,
  suiteName: string,
  cand: Phase12DMethodSummary,
  ctrl: Phase12DMethodSummary,
): { improvements: string[]; regressions: string[] } {
  const improvements: string[] = [];
  const regressions: string[] = [];

  const checkLowerBetter = (
    name: string,
    candRate: ValidationRateMetric,
    ctrlRate: ValidationRateMetric,
  ) => {
    const cPct = candRate.percent;
    const kPct = ctrlRate.percent;
    if (cPct === null || kPct === null) return;
    if (candRate.numerator < ctrlRate.numerator || cPct < kPct) {
      improvements.push(
        `[${suiteName}] ${candidateLabel} reduced ${name}: ${candRate.display} vs Control ${ctrlRate.display}`,
      );
    } else if (candRate.numerator > ctrlRate.numerator || cPct > kPct) {
      regressions.push(
        `[${suiteName}] ${candidateLabel} increased ${name}: ${candRate.display} vs Control ${ctrlRate.display}`,
      );
    }
  };

  const checkHigherBetter = (
    name: string,
    candRate: ValidationRateMetric,
    ctrlRate: ValidationRateMetric,
  ) => {
    const cPct = candRate.percent;
    const kPct = ctrlRate.percent;
    if (cPct === null || kPct === null) return;
    if (cPct > kPct || (cPct === kPct && candRate.numerator > ctrlRate.numerator)) {
      improvements.push(
        `[${suiteName}] ${candidateLabel} improved ${name}: ${candRate.display} vs Control ${ctrlRate.display}`,
      );
    } else if (cPct < kPct || (cPct === kPct && candRate.numerator < ctrlRate.numerator)) {
      regressions.push(
        `[${suiteName}] ${candidateLabel} regressed ${name}: ${candRate.display} vs Control ${ctrlRate.display}`,
      );
    }
  };

  checkLowerBetter(
    'unsafe correction rate',
    cand.metrics.unsafeCorrectionRate,
    ctrl.metrics.unsafeCorrectionRate,
  );
  checkLowerBetter('unsafe HOLD rate', cand.unsafeHoldRate, ctrl.unsafeHoldRate);
  checkLowerBetter(
    'total unsafe decisive rate',
    cand.totalUnsafeActionRate,
    ctrl.totalUnsafeActionRate,
  );
  checkHigherBetter(
    'safe abstention rate',
    cand.metrics.safeAbstentionRate,
    ctrl.metrics.safeAbstentionRate,
  );
  checkHigherBetter(
    'decisive accuracy',
    cand.metrics.decisiveAccuracy,
    ctrl.metrics.decisiveAccuracy,
  );
  checkHigherBetter(
    'decision coverage',
    cand.metrics.decisionCoverage,
    ctrl.metrics.decisionCoverage,
  );
  checkLowerBetter(
    'unnecessary abstention rate',
    cand.metrics.unnecessaryAbstentionRate,
    ctrl.metrics.unnecessaryAbstentionRate,
  );
  checkLowerBetter(
    'false correction rate',
    cand.metrics.falseCorrectionRate,
    ctrl.metrics.falseCorrectionRate,
  );
  checkLowerBetter(
    'false HOLD missed-shift rate',
    cand.metrics.falseHoldMissedShiftRate,
    ctrl.metrics.falseHoldMissedShiftRate,
  );

  return { improvements, regressions };
}

export function runPhase12DComparison(): Phase12DComparisonBundle {
  const project = SYNTHETIC_PROJECTS[0];
  const refTol = FROZEN_VALIDATION_CONFIG.primaryReferenceToleranceUrad;

  // Verify seed disjointness against all prior/excluded seeds (dev seeds 8101-8202 are dev-only)
  const excludedSet = new Set(PHASE12D_EXCLUDED_SEEDS);
  const evalSeeds = [...PHASE12D_FRESH_STANDARD_SEEDS, ...PHASE12D_ROBUSTNESS_SEEDS];
  const excludedSeedsVerifiedDisjoint = evalSeeds.every((s) => !excludedSet.has(s));
  if (!excludedSeedsVerifiedDisjoint) {
    throw new Error('Phase 12D evaluation seeds overlap with excluded prior seeds.');
  }

  let proxyGuardedEvaluations = 0;
  const auditTracker = {
    forbiddenAttempts: 0,
    accessedObservableFields: new Set<string>(),
  };

  const evaluateBatch = (
    suite: 'fresh-standard' | 'model-shift-robustness',
    items: ReadonlyArray<{
      sliceKey: string;
      sliceLabel: string;
      truth: LatentPhysicalTruth;
      observedFrame: TelemetryFrame;
    }>,
  ) => {
    const ctrlRecs: Array<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }> = [];
    const s65Recs: Array<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }> = [];
    const b62Recs: Array<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }> = [];

    const bySlice = new Map<
      string,
      {
        label: string;
        ctrl: Array<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }>;
        s65: Array<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }>;
        b62: Array<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }>;
      }
    >();

    const rows: Phase12DEvaluatedCaseRow[] = [];
    const seenCaseIds = new Set<string>();
    let duplicateCaseIds = 0;

    for (const item of items) {
      if (seenCaseIds.has(item.truth.caseId)) {
        duplicateCaseIds++;
      } else {
        seenCaseIds.add(item.truth.caseId);
      }

      const oracle = deriveIndependentPhysicalOracle(item.truth, refTol);

      const gCtrl = createGuardedObservableFrame(item.observedFrame, auditTracker);
      const ctrlRes = evaluateV2SafeTrimControl(gCtrl, project);
      proxyGuardedEvaluations++;

      const g65 = createGuardedObservableFrame(item.observedFrame, auditTracker);
      const s65Res = evaluateDecisionV22(g65, project);
      proxyGuardedEvaluations++;

      const g62 = createGuardedObservableFrame(item.observedFrame, auditTracker);
      const b62Res = evaluateDecisionV22Balanced(g62, project);
      proxyGuardedEvaluations++;

      ctrlRecs.push({ oracleClass: oracle.oracleClass, evalRes: ctrlRes });
      s65Recs.push({ oracleClass: oracle.oracleClass, evalRes: s65Res });
      b62Recs.push({ oracleClass: oracle.oracleClass, evalRes: b62Res });

      let bucket = bySlice.get(item.sliceKey);
      if (!bucket) {
        bucket = { label: item.sliceLabel, ctrl: [], s65: [], b62: [] };
        bySlice.set(item.sliceKey, bucket);
      }
      bucket.ctrl.push({ oracleClass: oracle.oracleClass, evalRes: ctrlRes });
      bucket.s65.push({ oracleClass: oracle.oracleClass, evalRes: s65Res });
      bucket.b62.push({ oracleClass: oracle.oracleClass, evalRes: b62Res });

      rows.push({
        suite,
        caseId: item.truth.caseId,
        seed: item.truth.seed,
        regimeOrScenario: item.sliceKey,
        oracleClass: oracle.oracleClass,
        trueAngularErrUrad: item.truth.trueAngularErrorUrad,
        trueChannelFault: item.truth.trueChannelFault,
        truePathTransmittance: item.truth.truePathTransmittance,
        obsTotalErrUrad: item.observedFrame.totalAngularErrUrad,
        obsBrightnessPct: item.observedFrame.relativeBrightnessPct,
        obsRxPowerDbm: item.observedFrame.rxPowerDbm,
        obsScintillation: item.observedFrame.scintillationIndex,
        controlDecision: ctrlRes.decisionState,
        controlTrimViolation: hasNonNullNonActionTrim(ctrlRes) || hasNonZeroNonActionTrim(ctrlRes),
        v22Safe65Decision: s65Res.decisionState,
        v22Safe65TrimViolation: hasNonNullNonActionTrim(s65Res) || hasNonZeroNonActionTrim(s65Res),
        v22Balanced62Decision: b62Res.decisionState,
        v22Balanced62TrimViolation:
          hasNonNullNonActionTrim(b62Res) || hasNonZeroNonActionTrim(b62Res),
      });
    }

    const breakdown: Phase12DSliceRow[] = Array.from(bySlice.entries()).map(([key, bucket]) => ({
      key,
      label: bucket.label,
      totalCases: bucket.ctrl.length,
      control: summarizeRecords(bucket.ctrl),
      v22Safe65: summarizeRecords(bucket.s65),
      v22Balanced62: summarizeRecords(bucket.b62),
    }));

    return {
      totalCases: items.length,
      uniqueCaseIds: seenCaseIds.size,
      duplicateCaseIds,
      control: summarizeRecords(ctrlRecs),
      v22Safe65: summarizeRecords(s65Recs),
      v22Balanced62: summarizeRecords(b62Recs),
      breakdown,
      rows,
    };
  };

  // Dev audit summary (already frozen prior to unseen runs)
  const devStdRaw = generateValidationDataset(
    PHASE12D_DEV_STANDARD_SEEDS,
    FROZEN_VALIDATION_CONFIG.scenarios,
    project.focalLengthMm,
  ).map((s) => ({
    sliceKey: s.truth.scenarioId,
    sliceLabel: s.truth.scenarioLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));
  const devRobRaw = generatePhase12DRobustnessSamples(
    PHASE12D_DEV_ROBUSTNESS_SEEDS,
    project.focalLengthMm,
    100,
  ).map((s) => ({
    sliceKey: s.regime,
    sliceLabel: s.regimeLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));

  const devStdEval = evaluateBatch('fresh-standard', devStdRaw);
  const devRobEval = evaluateBatch('model-shift-robustness', devRobRaw);

  // Fresh unseen standard seeds [9901-9905]
  const freshStdRaw = generateValidationDataset(
    PHASE12D_FRESH_STANDARD_SEEDS,
    FROZEN_VALIDATION_CONFIG.scenarios,
    project.focalLengthMm,
  ).map((s) => ({
    sliceKey: s.truth.scenarioId,
    sliceLabel: s.truth.scenarioLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));
  const freshStdEval = evaluateBatch('fresh-standard', freshStdRaw);

  // Fresh unseen robustness seeds [9951-9953]
  const freshRobRaw = generatePhase12DRobustnessSamples(
    PHASE12D_ROBUSTNESS_SEEDS,
    project.focalLengthMm,
    100,
  ).map((s) => ({
    sliceKey: s.regime,
    sliceLabel: s.regimeLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));
  const freshRobEval = evaluateBatch('model-shift-robustness', freshRobRaw);

  const cmp65Std = compareCandidateVsControl(
    'V2.2 (65% Floor)',
    'Fresh Standard 9901-9905',
    freshStdEval.v22Safe65,
    freshStdEval.control,
  );
  const cmp65Rob = compareCandidateVsControl(
    'V2.2 (65% Floor)',
    'Robustness 9951-9953',
    freshRobEval.v22Safe65,
    freshRobEval.control,
  );

  const cmp62Std = compareCandidateVsControl(
    'V2.2-62 (62% Floor)',
    'Fresh Standard 9901-9905',
    freshStdEval.v22Balanced62,
    freshStdEval.control,
  );
  const cmp62Rob = compareCandidateVsControl(
    'V2.2-62 (62% Floor)',
    'Robustness 9951-9953',
    freshRobEval.v22Balanced62,
    freshRobEval.control,
  );

  // Explicitly report yaw slice deltas honestly as well
  const yawSlice = freshStdEval.breakdown.find(
    (r) => r.key === ('pure-yaw-displacement' satisfies ValidationScenarioId),
  );
  if (yawSlice) {
    for (const [label, candSummary, imp, reg] of [
      ['V2.2 (65% Floor)', yawSlice.v22Safe65, cmp65Std.improvements, cmp65Std.regressions],
      ['V2.2-62 (62% Floor)', yawSlice.v22Balanced62, cmp62Std.improvements, cmp62Std.regressions],
    ] as const) {
      const cCov = candSummary.metrics.decisionCoverage.numerator;
      const kCov = yawSlice.control.metrics.decisionCoverage.numerator;
      const cDec = candSummary.metrics.decisionCoverage.denominator;
      if (cCov < kCov) {
        reg.push(
          `[Fresh Standard pure-yaw-displacement] ${label} yaw coverage: ${cCov}/${cDec} vs Control ${kCov}/${cDec}`,
        );
      } else {
        imp.push(
          `[Fresh Standard pure-yaw-displacement] ${label} preserved yaw coverage: ${cCov}/${cDec} (vs Control ${kCov}/${cDec})`,
        );
      }
    }
  }

  return {
    provenanceLabel:
      'INDEPENDENT SYNTHETIC VALIDATION (PHASE 12D) — NOT PHYSICALLY OR FIELD VALIDATED',
    executedAtIso: new Date().toISOString(),
    ruleVersions: {
      control: CONTROL_RULE_VERSION,
      v22Safe65: METHOD_B_V22_RULE_VERSION,
      v22Balanced62: METHOD_B_V22_BALANCED_RULE_VERSION,
    },
    v22FrozenThresholds: METHOD_B_V22_FROZEN_THRESHOLDS,
    v22BalancedThresholds: METHOD_B_V22_BALANCED_THRESHOLDS,
    excludedSeedsVerifiedDisjoint,
    referenceToleranceUrad: refTol,
    zeroLeakageGuard: {
      proxyGuardedEvaluations,
      forbiddenReadAttempts: auditTracker.forbiddenAttempts,
    },
    devCalibrationSummary: {
      standardSeeds: PHASE12D_DEV_STANDARD_SEEDS,
      standardCases: devStdEval.totalCases,
      robustnessSeeds: PHASE12D_DEV_ROBUSTNESS_SEEDS,
      robustnessCases: devRobEval.totalCases,
      controlStd: devStdEval.control,
      v22Safe65Std: devStdEval.v22Safe65,
      v22Balanced62Std: devStdEval.v22Balanced62,
      controlRob: devRobEval.control,
      v22Safe65Rob: devRobEval.v22Safe65,
      v22Balanced62Rob: devRobEval.v22Balanced62,
    },
    freshStandardSummary: {
      seeds: PHASE12D_FRESH_STANDARD_SEEDS,
      totalCases: freshStdEval.totalCases,
      uniqueCaseIds: freshStdEval.uniqueCaseIds,
      duplicateCaseIds: freshStdEval.duplicateCaseIds,
      control: freshStdEval.control,
      v22Safe65: freshStdEval.v22Safe65,
      v22Balanced62: freshStdEval.v22Balanced62,
      scenarioBreakdown: freshStdEval.breakdown,
    },
    robustnessSummary: {
      seeds: PHASE12D_ROBUSTNESS_SEEDS,
      totalCases: freshRobEval.totalCases,
      uniqueCaseIds: freshRobEval.uniqueCaseIds,
      duplicateCaseIds: freshRobEval.duplicateCaseIds,
      control: freshRobEval.control,
      v22Safe65: freshRobEval.v22Safe65,
      v22Balanced62: freshRobEval.v22Balanced62,
      regimeBreakdown: freshRobEval.breakdown,
    },
    improvementsSafe65VsControl: [...cmp65Std.improvements, ...cmp65Rob.improvements],
    regressionsSafe65VsControl: [...cmp65Std.regressions, ...cmp65Rob.regressions],
    improvementsBalanced62VsControl: [...cmp62Std.improvements, ...cmp62Rob.improvements],
    regressionsBalanced62VsControl: [...cmp62Std.regressions, ...cmp62Rob.regressions],
    freshStandardCases: freshStdEval.rows,
    robustnessCases: freshRobEval.rows,
  };
}

function escapeCsv(val: string | number | boolean | null): string {
  if (val === null) return '';
  const s = String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatPhase12DCasesCsv(rows: readonly Phase12DEvaluatedCaseRow[]): string {
  const header = [
    'suite',
    'caseId',
    'seed',
    'regimeOrScenario',
    'oracleClass',
    'trueAngularErrUrad',
    'trueChannelFault',
    'truePathTransmittance',
    'obsTotalErrUrad',
    'obsBrightnessPct',
    'obsRxPowerDbm',
    'obsScintillation',
    'controlDecision',
    'controlTrimViolation',
    'v22Safe65Decision',
    'v22Safe65TrimViolation',
    'v22Balanced62Decision',
    'v22Balanced62TrimViolation',
  ].join(',');

  const lines = rows.map((r) =>
    [
      r.suite,
      r.caseId,
      r.seed,
      r.regimeOrScenario,
      r.oracleClass,
      r.trueAngularErrUrad,
      r.trueChannelFault,
      r.truePathTransmittance,
      r.obsTotalErrUrad,
      r.obsBrightnessPct,
      r.obsRxPowerDbm,
      r.obsScintillation,
      r.controlDecision,
      r.controlTrimViolation,
      r.v22Safe65Decision,
      r.v22Safe65TrimViolation,
      r.v22Balanced62Decision,
      r.v22Balanced62TrimViolation,
    ]
      .map(escapeCsv)
      .join(','),
  );

  return [header, ...lines].join('\n');
}
