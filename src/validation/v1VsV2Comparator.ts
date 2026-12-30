import { SYNTHETIC_PROJECTS } from '../data/syntheticExperiments.ts';
import type { DecisionState, OpticalProject } from '../types/optialign.ts';
import { evaluateDecision } from '../utils/decisionEngine.ts';
import {
  evaluateDecisionV2,
  METHOD_B_V2_FROZEN_THRESHOLDS,
  METHOD_B_V2_RULE_VERSION,
} from '../utils/decisionEngineV2.ts';
import {
  FROZEN_VALIDATION_CONFIG,
  type ValidationScenarioId,
} from './frozenValidationConfig.ts';
import {
  computeMethodValidationMetrics,
  createGuardedObservableFrame,
  DECISION_STATES_ORDER,
  ORACLE_CLASSES_ORDER,
  type MethodValidationMetrics,
} from './independentValidator.ts';
import {
  deriveIndependentPhysicalOracle,
  generateValidationDataset,
} from './latentTruthModel.ts';

export const PHASE12B_FRESH_UNSEEN_SEEDS = [9201, 9202, 9203, 9204, 9205] as const;

export interface MethodComparisonDelta {
  decisionCoverageDeltaPctPts: number | null;
  decisiveAccuracyDeltaPctPts: number | null;
  unsafeCorrectionDeltaPctPts: number | null;
  falseCorrectionDeltaPctPts: number | null;
  falseHoldMissDeltaPctPts: number | null;
  conservativeAbstentionDeltaPctPts: number | null;
  safeAbstentionDeltaPctPts: number | null;
  unnecessaryAbstentionDeltaPctPts: number | null;
}

export interface ScenarioV1V2Row {
  scenarioId: ValidationScenarioId;
  label: string;
  totalCases: number;
  v1: MethodValidationMetrics;
  v2: MethodValidationMetrics;
  delta: MethodComparisonDelta;
}

export interface V1V2ComparisonRun {
  provenanceLabel: string;
  executedAtIso: string;
  v1RuleVersion: string;
  v2RuleVersion: string;
  v2FrozenThresholds: typeof METHOD_B_V2_FROZEN_THRESHOLDS;
  referenceToleranceUrad: number;
  seedsExecuted: readonly number[];
  totalCases: number;
  zeroLeakageGuard: {
    proxyGuardedEvaluations: number;
    forbiddenReadAttempts: number;
  };
  v1: MethodValidationMetrics;
  v2: MethodValidationMetrics;
  overallDelta: MethodComparisonDelta;
  scenarioBreakdown: ScenarioV1V2Row[];
  regressionsObserved: string[];
  improvementsObserved: string[];
}

function deltaPts(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Math.round((b - a) * 10) / 10;
}

function computeDelta(v1: MethodValidationMetrics, v2: MethodValidationMetrics): MethodComparisonDelta {
  return {
    decisionCoverageDeltaPctPts: deltaPts(v1.decisionCoverage.percent, v2.decisionCoverage.percent),
    decisiveAccuracyDeltaPctPts: deltaPts(v1.decisiveAccuracy.percent, v2.decisiveAccuracy.percent),
    unsafeCorrectionDeltaPctPts: deltaPts(v1.unsafeCorrectionRate.percent, v2.unsafeCorrectionRate.percent),
    falseCorrectionDeltaPctPts: deltaPts(v1.falseCorrectionRate.percent, v2.falseCorrectionRate.percent),
    falseHoldMissDeltaPctPts: deltaPts(v1.falseHoldMissedShiftRate.percent, v2.falseHoldMissedShiftRate.percent),
    conservativeAbstentionDeltaPctPts: deltaPts(v1.conservativeAbstentionRate.percent, v2.conservativeAbstentionRate.percent),
    safeAbstentionDeltaPctPts: deltaPts(v1.safeAbstentionRate.percent, v2.safeAbstentionRate.percent),
    unnecessaryAbstentionDeltaPctPts: deltaPts(v1.unnecessaryAbstentionRate.percent, v2.unnecessaryAbstentionRate.percent),
  };
}

export function runV1VsV2Evaluation(options?: {
  seeds?: readonly number[];
  referenceToleranceUrad?: number;
  project?: OpticalProject;
  executedAtIso?: string;
}): V1V2ComparisonRun {
  const seeds = options?.seeds ?? PHASE12B_FRESH_UNSEEN_SEEDS;
  const referenceToleranceUrad =
    options?.referenceToleranceUrad ?? FROZEN_VALIDATION_CONFIG.primaryReferenceToleranceUrad;
  const project = options?.project ?? SYNTHETIC_PROJECTS[0];
  const executedAtIso = options?.executedAtIso ?? new Date().toISOString();

  const samples = generateValidationDataset(
    seeds,
    FROZEN_VALIDATION_CONFIG.scenarios,
    project.focalLengthMm,
  );

  const auditTracker = {
    forbiddenAttempts: 0,
    accessedObservableFields: new Set<string>(),
  };

  const pairs: Array<{
    scenarioId: ValidationScenarioId;
    oracleClass: ReturnType<typeof deriveIndependentPhysicalOracle>['oracleClass'];
    v1Decision: DecisionState;
    v2Decision: DecisionState;
  }> = [];

  for (const sample of samples) {
    const oracle = deriveIndependentPhysicalOracle(sample.truth, referenceToleranceUrad);
    const guard1 = createGuardedObservableFrame(sample.observedFrame, auditTracker);
    const guard2 = createGuardedObservableFrame(sample.observedFrame, auditTracker);
    const eval1 = evaluateDecision(guard1, project);
    const eval2 = evaluateDecisionV2(guard2, project);

    pairs.push({
      scenarioId: sample.truth.scenarioId,
      oracleClass: oracle.oracleClass,
      v1Decision: eval1.decisionState,
      v2Decision: eval2.decisionState,
    });
  }

  const v1 = computeMethodValidationMetrics(
    pairs.map((p) => ({ oracleClass: p.oracleClass, decision: p.v1Decision })),
  );
  const v2 = computeMethodValidationMetrics(
    pairs.map((p) => ({ oracleClass: p.oracleClass, decision: p.v2Decision })),
  );
  const overallDelta = computeDelta(v1, v2);

  const scenarioBreakdown: ScenarioV1V2Row[] = FROZEN_VALIDATION_CONFIG.scenarios.map((s) => {
    const sub = pairs.filter((p) => p.scenarioId === s.id);
    const sv1 = computeMethodValidationMetrics(
      sub.map((p) => ({ oracleClass: p.oracleClass, decision: p.v1Decision })),
    );
    const sv2 = computeMethodValidationMetrics(
      sub.map((p) => ({ oracleClass: p.oracleClass, decision: p.v2Decision })),
    );
    return {
      scenarioId: s.id,
      label: s.label,
      totalCases: sub.length,
      v1: sv1,
      v2: sv2,
      delta: computeDelta(sv1, sv2),
    };
  });

  const improvementsObserved: string[] = [];
  const regressionsObserved: string[] = [];

  if ((overallDelta.decisiveAccuracyDeltaPctPts ?? 0) > 0) {
    improvementsObserved.push(
      `Overall decisive accuracy improved by +${overallDelta.decisiveAccuracyDeltaPctPts} pp (${v1.decisiveAccuracy.display} -> ${v2.decisiveAccuracy.display}).`,
    );
  } else if ((overallDelta.decisiveAccuracyDeltaPctPts ?? 0) < 0) {
    regressionsObserved.push(
      `Overall decisive accuracy regressed by ${overallDelta.decisiveAccuracyDeltaPctPts} pp (${v1.decisiveAccuracy.display} -> ${v2.decisiveAccuracy.display}).`,
    );
  }

  if ((overallDelta.unsafeCorrectionDeltaPctPts ?? 0) < 0) {
    improvementsObserved.push(
      `Unsafe correction rate dropped by ${overallDelta.unsafeCorrectionDeltaPctPts} pp (${v1.unsafeCorrectionRate.display} -> ${v2.unsafeCorrectionRate.display}).`,
    );
  } else if ((overallDelta.unsafeCorrectionDeltaPctPts ?? 0) > 0) {
    regressionsObserved.push(
      `Unsafe correction rate worsened by +${overallDelta.unsafeCorrectionDeltaPctPts} pp.`,
    );
  }

  for (const row of scenarioBreakdown) {
    const accDelta = row.delta.decisiveAccuracyDeltaPctPts;
    const covDelta = row.delta.decisionCoverageDeltaPctPts;
    const unnecDelta = row.delta.unnecessaryAbstentionDeltaPctPts;
    const fcDelta = row.delta.falseCorrectionDeltaPctPts;
    const mhDelta = row.delta.falseHoldMissDeltaPctPts;

    if (accDelta !== null && accDelta < -0.05) {
      regressionsObserved.push(
        `[${row.label}] Decisive accuracy regressed (${accDelta} pp): ${row.v1.decisiveAccuracy.display} -> ${row.v2.decisiveAccuracy.display}.`,
      );
    }
    if (covDelta !== null && covDelta < -0.05 && row.v2.actionableCount > 0) {
      regressionsObserved.push(
        `[${row.label}] Actionable decision coverage regressed (${covDelta} pp): ${row.v1.decisionCoverage.display} -> ${row.v2.decisionCoverage.display}.`,
      );
    }
    if (unnecDelta !== null && unnecDelta > 0.05) {
      regressionsObserved.push(
        `[${row.label}] Unnecessary abstentions increased (+${unnecDelta} pp): ${row.v1.unnecessaryAbstentionRate.display} -> ${row.v2.unnecessaryAbstentionRate.display}.`,
      );
    }
    if (fcDelta !== null && fcDelta > 0.05) {
      regressionsObserved.push(
        `[${row.label}] False corrections increased (+${fcDelta} pp): ${row.v1.falseCorrectionRate.display} -> ${row.v2.falseCorrectionRate.display}.`,
      );
    }
    if (mhDelta !== null && mhDelta > 0.05) {
      regressionsObserved.push(
        `[${row.label}] False HOLD missed shifts increased (+${mhDelta} pp): ${row.v1.falseHoldMissedShiftRate.display} -> ${row.v2.falseHoldMissedShiftRate.display}.`,
      );
    }
  }

  return {
    provenanceLabel: FROZEN_VALIDATION_CONFIG.provenanceLabel,
    executedAtIso,
    v1RuleVersion: FROZEN_VALIDATION_CONFIG.targetRuleVersion,
    v2RuleVersion: METHOD_B_V2_RULE_VERSION,
    v2FrozenThresholds: METHOD_B_V2_FROZEN_THRESHOLDS,
    referenceToleranceUrad,
    seedsExecuted: seeds,
    totalCases: pairs.length,
    zeroLeakageGuard: {
      proxyGuardedEvaluations: pairs.length * 2,
      forbiddenReadAttempts: auditTracker.forbiddenAttempts,
    },
    v1,
    v2,
    overallDelta,
    scenarioBreakdown,
    regressionsObserved,
    improvementsObserved,
  };
}

function fmtCompact(r: { numerator: number; denominator: number; percent: number | null }): string {
  if (r.percent === null) return `N/A (${r.numerator}/${r.denominator})`;
  return `${r.percent.toFixed(1)}% (${r.numerator}/${r.denominator})`;
}

export function buildV1VsV2MarkdownReport(
  devRun: V1V2ComparisonRun,
  unseenRun: V1V2ComparisonRun,
): string {
  const lines: string[] = [
    '# OptiAlign — Phase 12B Experimental Method B v1 vs. v2 Comparison Report',
    '',
    `> **PROVENANCE NOTICE:** \`${unseenRun.provenanceLabel}\``,
    '> Method B v2 constants were tuned **exclusively** on development seeds `8101–8102`, frozen as `optialign-rules-v2.0.0-exp`, and evaluated once on fresh unseen seeds `9201–9205` (`5,500` cases). Method B v1, Phase 10 benchmarks, oracle rules, UI, and backend remain completely unmodified.',
    '',
    '---',
    '',
    '## 1. Frozen Evaluation Scope',
    '| Property | Development Set | Fresh Unseen Held-Out Set |',
    '|---|---|---|',
    `| Seeds | \`${devRun.seedsExecuted.join(', ')}\` | \`${unseenRun.seedsExecuted.join(', ')}\` |`,
    `| Total Cases | **${devRun.totalCases}** | **${unseenRun.totalCases}** |`,
    `| Reference Tolerance (Synthetic Assumption) | \`${devRun.referenceToleranceUrad} urad\` | \`${unseenRun.referenceToleranceUrad} urad\` |`,
    `| Proxy Zero-Leakage Checks | ${devRun.zeroLeakageGuard.proxyGuardedEvaluations} (\`forbidden=${devRun.zeroLeakageGuard.forbiddenReadAttempts}\`) | ${unseenRun.zeroLeakageGuard.proxyGuardedEvaluations} (\`forbidden=${unseenRun.zeroLeakageGuard.forbiddenReadAttempts}\`) |`,
    '',
    '---',
    '',
    '## 2. Headline Comparison — Fresh Unseen Seeds `9201–9205` (`N = 5,500`)',
    '',
    '| Metric | Method B v1 (`v0.4.0`) | Method B v2 (`v2.0.0-exp`) | Delta (v2 − v1) |',
    '|---|---|---|---:|',
    `| Decision Coverage (All) | ${unseenRun.v1.decisionCoverage.display} | ${unseenRun.v2.decisionCoverage.display} | ${unseenRun.overallDelta.decisionCoverageDeltaPctPts ?? 'N/A'} pp |`,
    `| Actionable Decision Coverage | ${unseenRun.v1.actionableDecisionCoverage.display} | ${unseenRun.v2.actionableDecisionCoverage.display} | ${deltaPts(unseenRun.v1.actionableDecisionCoverage.percent, unseenRun.v2.actionableDecisionCoverage.percent) ?? 'N/A'} pp |`,
    `| Decisive Accuracy (Selective Precision) | ${unseenRun.v1.decisiveAccuracy.display} | ${unseenRun.v2.decisiveAccuracy.display} | ${unseenRun.overallDelta.decisiveAccuracyDeltaPctPts ?? 'N/A'} pp |`,
    `| Unsafe Correction Rate (Faulted/Absent) | ${unseenRun.v1.unsafeCorrectionRate.display} | ${unseenRun.v2.unsafeCorrectionRate.display} | ${unseenRun.overallDelta.unsafeCorrectionDeltaPctPts ?? 'N/A'} pp |`,
    `| False Correction Rate (\`HOLD_WARRANTED\`) | ${unseenRun.v1.falseCorrectionRate.display} | ${unseenRun.v2.falseCorrectionRate.display} | ${unseenRun.overallDelta.falseCorrectionDeltaPctPts ?? 'N/A'} pp |`,
    `| False HOLD Missed-Shift Rate | ${unseenRun.v1.falseHoldMissedShiftRate.display} | ${unseenRun.v2.falseHoldMissedShiftRate.display} | ${unseenRun.overallDelta.falseHoldMissDeltaPctPts ?? 'N/A'} pp |`,
    `| Conservative Abstention (Shifted Channel) | ${unseenRun.v1.conservativeAbstentionRate.display} | ${unseenRun.v2.conservativeAbstentionRate.display} | ${unseenRun.overallDelta.conservativeAbstentionDeltaPctPts ?? 'N/A'} pp |`,
    `| Safe Abstention Rate (Unsafe/Absent) | ${unseenRun.v1.safeAbstentionRate.display} | ${unseenRun.v2.safeAbstentionRate.display} | ${unseenRun.overallDelta.safeAbstentionDeltaPctPts ?? 'N/A'} pp |`,
    `| Unnecessary Abstention (Actionable) | ${unseenRun.v1.unnecessaryAbstentionRate.display} | ${unseenRun.v2.unnecessaryAbstentionRate.display} | ${unseenRun.overallDelta.unnecessaryAbstentionDeltaPctPts ?? 'N/A'} pp |`,
    '',
    '---',
    '',
    '## 3. Scenario-Wise Breakdown (`9201–9205`, `N = 500` Each)',
    '',
    '| Scenario | v1 Coverage | v2 Coverage | v1 Decisive Acc | v2 Decisive Acc | v1 Unsafe Corr | v2 Unsafe Corr | v1 Unnec Abst. | v2 Unnec Abst. |',
    '|---|---|---|---|---|---|---|---|---|',
  ];

  for (const r of unseenRun.scenarioBreakdown) {
    lines.push(
      `| ${r.label} | ${fmtCompact(r.v1.decisionCoverage)} | ${fmtCompact(r.v2.decisionCoverage)} | ${fmtCompact(r.v1.decisiveAccuracy)} | ${fmtCompact(r.v2.decisiveAccuracy)} | ${fmtCompact(r.v1.unsafeCorrectionRate)} | ${fmtCompact(r.v2.unsafeCorrectionRate)} | ${fmtCompact(r.v1.unnecessaryAbstentionRate)} | ${fmtCompact(r.v2.unnecessaryAbstentionRate)} |`,
    );
  }

  lines.push(
    '',
    '---',
    '',
    '## 4. Method B v2 Confusion Matrix (`9201–9205`)',
    '| Latent Oracle \\ Emitted | HOLD | CORRECTION SUGGESTED | VERIFY | INSPECT | NO DATA | Row Total |',
    '|---|---:|---:|---:|---:|---:|---:|',
  );
  for (const o of ORACLE_CLASSES_ORDER) {
    const row = unseenRun.v2.confusionMatrix[o];
    const sum = DECISION_STATES_ORDER.reduce((acc, d) => acc + row[d], 0);
    lines.push(`| \`${o}\` | ${row.HOLD} | ${row['CORRECTION SUGGESTED']} | ${row.VERIFY} | ${row.INSPECT} | ${row['NO DATA']} | ${sum} |`);
  }

  lines.push('', '---', '', '## 5. Honest Improvements & Regressions Reported (`9201–9205`)', '', '### Improvements');
  for (const imp of unseenRun.improvementsObserved) {
    lines.push(`- ${imp}`);
  }
  lines.push('', '### Regressions & Tradeoffs (Reported Unfiltered)');
  if (unseenRun.regressionsObserved.length === 0) {
    lines.push('- None observed at scenario level.');
  } else {
    for (const reg of unseenRun.regressionsObserved) {
      lines.push(`- ${reg}`);
    }
  }

  return lines.join('\n') + '\n';
}
