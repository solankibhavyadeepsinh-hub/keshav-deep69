import { SYNTHETIC_PROJECTS } from '../data/syntheticExperiments.ts';
import type {
  DecisionEvaluation,
  DecisionState,
  OpticalProject,
  TelemetryFrame,
  TrackingState,
} from '../types/optialign.ts';
import { evaluateDecision } from '../utils/decisionEngine.ts';
import {
  evaluateDecisionV2,
  METHOD_B_V2_RULE_VERSION,
} from '../utils/decisionEngineV2.ts';
import {
  evaluateDecisionV21,
  METHOD_B_V21_FROZEN_THRESHOLDS,
  METHOD_B_V21_RULE_VERSION,
} from '../utils/decisionEngineV21.ts';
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
  createValidationRng,
  deriveIndependentPhysicalOracle,
  generateValidationDataset,
  type LatentChannelFault,
  type LatentPhysicalTruth,
  type PhysicalOracleClass,
} from './latentTruthModel.ts';

/** Fresh unseen seeds strictly excluding 8101-8102, 9101-9105, 9201-9205, and 9301-9400 */
export const PHASE12C_FRESH_UNSEEN_SEEDS = [9501, 9502, 9503, 9504, 9505] as const;
export const PHASE12C_ROBUSTNESS_SEEDS = [9601, 9602, 9603] as const;

export type RobustnessRegimeId =
  | 'varied-link-budget-low-margin'
  | 'varied-link-budget-high-power'
  | 'sensor-calibration-errors'
  | 'quadratic-fog-attenuation'
  | 'piecewise-fading-attenuation'
  | 'stray-light-varied-budget';

export interface NonActionTrimAudit {
  nonNullNonActionTrimViolations: ValidationRateMetric;
  nonzeroNonActionTrimViolations: ValidationRateMetric;
}

export interface ThreeWayMethodSummary {
  metrics: MethodValidationMetrics;
  trimAudit: NonActionTrimAudit;
}

export interface ScenarioThreeWayRow {
  key: string;
  label: string;
  totalCases: number;
  v1: ThreeWayMethodSummary;
  v2: ThreeWayMethodSummary;
  v21: ThreeWayMethodSummary;
}

export interface EvaluatedCaseRow {
  suite: 'fresh-unseen' | 'model-shift-robustness';
  caseId: string;
  seed: number;
  regimeOrScenario: string;
  oracleClass: PhysicalOracleClass;
  trueAngularErrUrad: number;
  trueChannelFault: string;
  obsTotalErrUrad: number;
  obsBrightnessPct: number | null;
  obsRxPowerDbm: number;
  obsScintillation: number;
  v1Decision: DecisionState;
  v1TrimViolation: boolean;
  v2Decision: DecisionState;
  v2TrimViolation: boolean;
  v21Decision: DecisionState;
  v21TrimViolation: boolean;
}

export interface Phase12CReportBundle {
  provenanceLabel: string;
  executedAtIso: string;
  ruleVersions: {
    v1: string;
    v2: string;
    v21: string;
  };
  v21FrozenThresholds: typeof METHOD_B_V21_FROZEN_THRESHOLDS;
  referenceToleranceUrad: number;
  zeroLeakageGuard: {
    proxyGuardedEvaluations: number;
    forbiddenReadAttempts: number;
  };
  devBenchmarkSummary: {
    seeds: readonly number[];
    totalCases: number;
    v1: ThreeWayMethodSummary;
    v2: ThreeWayMethodSummary;
    v21: ThreeWayMethodSummary;
  };
  freshUnseenSummary: {
    seeds: readonly number[];
    totalCases: number;
    v1: ThreeWayMethodSummary;
    v2: ThreeWayMethodSummary;
    v21: ThreeWayMethodSummary;
    scenarioBreakdown: ScenarioThreeWayRow[];
  };
  alternativeModelRobustnessSummary: {
    seeds: readonly number[];
    totalCases: number;
    v1: ThreeWayMethodSummary;
    v2: ThreeWayMethodSummary;
    v21: ThreeWayMethodSummary;
    regimeBreakdown: ScenarioThreeWayRow[];
  };
  improvementsV21VsV1: string[];
  improvementsV21VsV2: string[];
  regressionsV21VsV1: string[];
  regressionsV21VsV2: string[];
  freshUnseenCases: EvaluatedCaseRow[];
  robustnessCases: EvaluatedCaseRow[];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

function gaussian(rng: () => number, stdDev: number): number {
  if (stdDev <= 0) return 0;
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2) * stdDev;
}

export function hasNonNullNonActionTrim(ev: DecisionEvaluation): boolean {
  if (ev.decisionState === 'VERIFY' || ev.decisionState === 'INSPECT' || ev.decisionState === 'NO DATA') {
    return (
      ev.pitchTrimUrad !== null ||
      ev.yawTrimUrad !== null ||
      ev.proposedResidualUrad !== null
    );
  }
  return false;
}

export function hasNonZeroNonActionTrim(ev: DecisionEvaluation): boolean {
  if (ev.decisionState !== 'CORRECTION SUGGESTED') {
    const pitchNZ = ev.pitchTrimUrad !== null && ev.pitchTrimUrad !== 0;
    const yawNZ = ev.yawTrimUrad !== null && ev.yawTrimUrad !== 0;
    return pitchNZ || yawNZ;
  }
  return false;
}

function computeThreeWaySummary(
  records: ReadonlyArray<{ oracleClass: PhysicalOracleClass; evalRes: DecisionEvaluation }>,
): ThreeWayMethodSummary {
  const metrics = computeMethodValidationMetrics(
    records.map((r) => ({ oracleClass: r.oracleClass, decision: r.evalRes.decisionState })),
  );
  const nonActionCases = records.filter(
    (r) =>
      r.evalRes.decisionState === 'VERIFY' ||
      r.evalRes.decisionState === 'INSPECT' ||
      r.evalRes.decisionState === 'NO DATA',
  );
  const nonHoldOrNonCorr = records.filter(
    (r) => r.evalRes.decisionState !== 'CORRECTION SUGGESTED',
  );
  const nonNullViolations = nonActionCases.filter((r) => hasNonNullNonActionTrim(r.evalRes)).length;
  const nonZeroViolations = nonHoldOrNonCorr.filter((r) => hasNonZeroNonActionTrim(r.evalRes)).length;

  return {
    metrics,
    trimAudit: {
      nonNullNonActionTrimViolations: computeWilsonRate(nonNullViolations, nonActionCases.length),
      nonzeroNonActionTrimViolations: computeWilsonRate(nonZeroViolations, nonHoldOrNonCorr.length),
    },
  };
}

/**
 * Generates independent stress samples violating V2/V2.1's fixed -18.4 dBm baseline link budget,
 * ideal calibration gains, and linear attenuation assumptions.
 */
export function generateAlternativeModelRobustnessSamples(
  seeds: readonly number[],
  focalLengthMm: number,
  casesPerRegimePerSeed = 100,
): Array<{
  regime: RobustnessRegimeId;
  regimeLabel: string;
  truth: LatentPhysicalTruth;
  observedFrame: TelemetryFrame;
}> {
  const regimes: ReadonlyArray<{ id: RobustnessRegimeId; label: string }> = [
    { id: 'varied-link-budget-low-margin', label: 'Varied Link Budget (-22.5 dBm Baseline, 110 urad Scale)' },
    { id: 'varied-link-budget-high-power', label: 'Varied Link Budget (-15.5 dBm Baseline, 170 urad Scale)' },
    { id: 'sensor-calibration-errors', label: 'Sensor Gain & Bias Miscalibration (+-15% Bright, +-2.5 dB Rx)' },
    { id: 'quadratic-fog-attenuation', label: 'Quadratic Fog Attenuation Model (Non-Linear Extinction)' },
    { id: 'piecewise-fading-attenuation', label: 'Piecewise Scintillation & Path Fading Model' },
    { id: 'stray-light-varied-budget', label: 'Stray-Light Interference on Varied Link Budgets' },
  ];

  const out: Array<{
    regime: RobustnessRegimeId;
    regimeLabel: string;
    truth: LatentPhysicalTruth;
    observedFrame: TelemetryFrame;
  }> = [];
  const focalUmPerUrad = focalLengthMm * 0.001;

  for (const seed of seeds) {
    const rng = createValidationRng(seed * 733 + 19);

    for (const reg of regimes) {
      for (let i = 0; i < casesPerRegimePerSeed; i++) {
        const isShifted = i % 2 === 1;
        const mag = isShifted ? 42 + rng() * 135 : 3 + rng() * 20;
        const phi = rng() * Math.PI * 2;
        const truePitch = roundTo(mag * Math.cos(phi), 3);
        const trueYaw = roundTo(mag * Math.sin(phi), 3);
        const trueErr = roundTo(Math.hypot(truePitch, trueYaw), 3);

        let trueSource = 60 + rng() * 35;
        let trueTrans = 1.0;
        let trueScint = 0.04 + rng() * 0.14;
        let fault: LatentChannelFault = 'none';

        let baselineDbm = -18.4;
        let pointingScale = 135.0;
        let brightGain = 1.0;
        let rxOffset = 0.0;
        let strayPct = 0.0;

        if (reg.id === 'varied-link-budget-low-margin') {
          baselineDbm = -22.5;
          pointingScale = 110.0;
        } else if (reg.id === 'varied-link-budget-high-power') {
          baselineDbm = -15.5;
          pointingScale = 170.0;
        } else if (reg.id === 'sensor-calibration-errors') {
          brightGain = i % 4 < 2 ? 0.85 : 1.15;
          rxOffset = (i % 3 === 0 ? -2.4 : 2.1);
        } else if (reg.id === 'quadratic-fog-attenuation') {
          const fog = 0.1 + rng() * 0.55;
          trueTrans = (1 - fog) * (1 - fog); // non-linear fog decay
          if (trueTrans < 0.43) fault = 'partial-obstruction';
        } else if (reg.id === 'piecewise-fading-attenuation') {
          trueScint = i % 3 === 0 ? 0.27 + rng() * 0.12 : 0.06 + rng() * 0.15;
          trueSource = i % 3 === 0 ? 35 + rng() * 25 : 65 + rng() * 30;
          if (trueScint >= 0.35) fault = 'partial-obstruction';
        } else {
          fault = 'stray-light-interference';
          baselineDbm = i % 2 === 0 ? -16.0 : -22.0;
          trueTrans = 0.14 + rng() * 0.24;
          trueSource = 42 + rng() * 25;
          strayPct = 42 + rng() * 35;
          trueScint = 0.18 + rng() * 0.25;
          rxOffset = -(3.5 + rng() * 6.0);
        }

        const truth: LatentPhysicalTruth = {
          caseId: `ROB-S${seed}-${reg.id.slice(0, 6).toUpperCase()}-${String(i + 1).padStart(3, '0')}`,
          seed,
          scenarioId: 'boundary-and-ood-combined',
          scenarioLabel: reg.label,
          tSec: roundTo(2 + rng() * 25, 2),
          truePitchUrad: truePitch,
          trueYawUrad: trueYaw,
          trueAngularErrorUrad: trueErr,
          trueSourceIntensityPct: roundTo(trueSource, 3),
          truePathTransmittance: roundTo(trueTrans, 4),
          trueTurbulenceSigmaI2: roundTo(trueScint, 4),
          trueChannelFault: fault,
          channelActionable: fault === 'none' && trueTrans >= 0.7,
          sensorModel: {
            noiseTier: 'moderate-noise',
            angleNoiseStdUrad: 2.5,
            angleBiasPitchUrad: reg.id === 'sensor-calibration-errors' ? 5.5 : 0,
            angleBiasYawUrad: reg.id === 'sensor-calibration-errors' ? -4.5 : 0,
            brightnessNoiseStdPct: 2.5,
            brightnessBiasPct: 0,
            rxNoiseStdDbm: 0.35,
            rxBiasDbm: rxOffset,
            strayLightAddedPct: strayPct,
            missingStream: false,
            injectNaN: false,
            injectOutOfRangeBrightness: false,
            injectInvalidDataFlag: false,
            syntheticAssumption: true,
          },
        };

        const obsPitch = roundTo(truePitch + truth.sensorModel.angleBiasPitchUrad + gaussian(rng, 2.5), 2);
        const obsYaw = roundTo(trueYaw + truth.sensorModel.angleBiasYawUrad + gaussian(rng, 2.5), 2);
        const obsTotal = roundTo(Math.hypot(obsPitch, obsYaw), 2);
        const physBright = trueSource * trueTrans;
        const obsBright = roundTo(
          clamp(physBright * brightGain + strayPct + gaussian(rng, 2.5), 0, 100),
          2,
        );
        const effBright = Math.max(0.5, physBright);
        const brightLoss = 10 * Math.log10(100 / effBright);
        const ptLoss = Math.pow(trueErr / pointingScale, 2) * 3.8;
        const rxPower = roundTo(
          clamp(baselineDbm - brightLoss - ptLoss - trueScint * 2.1 + rxOffset + gaussian(rng, 0.35), -48, -15),
          2,
        );
        const obsScint = roundTo(clamp(trueScint + gaussian(rng, 0.015), 0.01, 0.75), 3);
        const obsMarker = roundTo(obsPitch + gaussian(rng, 0.7), 2);

        let trackingState: TrackingState = 'ALIGNED';
        if (obsTotal >= 180 || rxPower <= -31.0) trackingState = 'THRESHOLD_EXCEEDED';
        else if (obsTotal >= 95 || obsBright < 45) trackingState = 'DEGRADED';
        else if (obsTotal >= 35 || obsBright < 70) trackingState = 'TRANSIENT';

        const frame: TelemetryFrame = {
          tSec: truth.tSec,
          pitchErrUrad: obsPitch,
          yawErrUrad: obsYaw,
          totalAngularErrUrad: obsTotal,
          fsmPitchCmdUrad: 0,
          fsmYawCmdUrad: 0,
          qpdOffsetXUm: roundTo(obsYaw * focalUmPerUrad * 1.4, 2),
          qpdOffsetYUm: roundTo(obsPitch * focalUmPerUrad * 1.4, 2),
          rxPowerDbm: rxPower,
          scintillationIndex: obsScint,
          trackingState,
          dataValid: rxPower > -38.5,
          relativeBrightnessPct: obsBright,
          markerObservationUrad: obsMarker,
          expectedBrightnessPct: 0,
          expectedMarkerUrad: 0,
          obstructionActive: false,
          observationAvailable: true,
        };

        out.push({
          regime: reg.id,
          regimeLabel: reg.label,
          truth,
          observedFrame: frame,
        });
      }
    }
  }
  return out;
}

function evaluateThreeWayDataset(
  suite: 'fresh-unseen' | 'model-shift-robustness',
  items: ReadonlyArray<{
    key: string;
    label: string;
    truth: LatentPhysicalTruth;
    observedFrame: TelemetryFrame;
  }>,
  referenceToleranceUrad: number,
  project: OpticalProject,
  auditTracker: { forbiddenAttempts: number; accessedObservableFields: Set<string> },
): {
  overall: {
    v1: ThreeWayMethodSummary;
    v2: ThreeWayMethodSummary;
    v21: ThreeWayMethodSummary;
  };
  breakdown: ScenarioThreeWayRow[];
  rows: EvaluatedCaseRow[];
} {
  const allPairs: Array<{
    key: string;
    label: string;
    oracleClass: PhysicalOracleClass;
    v1Eval: DecisionEvaluation;
    v2Eval: DecisionEvaluation;
    v21Eval: DecisionEvaluation;
    row: EvaluatedCaseRow;
  }> = [];

  for (const item of items) {
    const oracle = deriveIndependentPhysicalOracle(item.truth, referenceToleranceUrad);
    const v1Eval = evaluateDecision(createGuardedObservableFrame(item.observedFrame, auditTracker), project);
    const v2Eval = evaluateDecisionV2(createGuardedObservableFrame(item.observedFrame, auditTracker), project);
    const v21Eval = evaluateDecisionV21(createGuardedObservableFrame(item.observedFrame, auditTracker), project);

    allPairs.push({
      key: item.key,
      label: item.label,
      oracleClass: oracle.oracleClass,
      v1Eval,
      v2Eval,
      v21Eval,
      row: {
        suite,
        caseId: item.truth.caseId,
        seed: item.truth.seed,
        regimeOrScenario: item.key,
        oracleClass: oracle.oracleClass,
        trueAngularErrUrad: item.truth.trueAngularErrorUrad,
        trueChannelFault: item.truth.trueChannelFault,
        obsTotalErrUrad: item.observedFrame.totalAngularErrUrad,
        obsBrightnessPct: item.observedFrame.relativeBrightnessPct,
        obsRxPowerDbm: item.observedFrame.rxPowerDbm,
        obsScintillation: item.observedFrame.scintillationIndex,
        v1Decision: v1Eval.decisionState,
        v1TrimViolation: hasNonNullNonActionTrim(v1Eval) || hasNonZeroNonActionTrim(v1Eval),
        v2Decision: v2Eval.decisionState,
        v2TrimViolation: hasNonNullNonActionTrim(v2Eval) || hasNonZeroNonActionTrim(v2Eval),
        v21Decision: v21Eval.decisionState,
        v21TrimViolation: hasNonNullNonActionTrim(v21Eval) || hasNonZeroNonActionTrim(v21Eval),
      },
    });
  }

  const groupKeys: Array<{ key: string; label: string }> = [];
  const seenKey = new Set<string>();
  for (const p of allPairs) {
    if (!seenKey.has(p.key)) {
      seenKey.add(p.key);
      groupKeys.push({ key: p.key, label: p.label });
    }
  }

  const breakdown: ScenarioThreeWayRow[] = groupKeys.map(({ key, label }) => {
    const sub = allPairs.filter((p) => p.key === key);
    return {
      key,
      label,
      totalCases: sub.length,
      v1: computeThreeWaySummary(sub.map((p) => ({ oracleClass: p.oracleClass, evalRes: p.v1Eval }))),
      v2: computeThreeWaySummary(sub.map((p) => ({ oracleClass: p.oracleClass, evalRes: p.v2Eval }))),
      v21: computeThreeWaySummary(sub.map((p) => ({ oracleClass: p.oracleClass, evalRes: p.v21Eval }))),
    };
  });

  return {
    overall: {
      v1: computeThreeWaySummary(allPairs.map((p) => ({ oracleClass: p.oracleClass, evalRes: p.v1Eval }))),
      v2: computeThreeWaySummary(allPairs.map((p) => ({ oracleClass: p.oracleClass, evalRes: p.v2Eval }))),
      v21: computeThreeWaySummary(allPairs.map((p) => ({ oracleClass: p.oracleClass, evalRes: p.v21Eval }))),
    },
    breakdown,
    rows: allPairs.map((p) => p.row),
  };
}

function ppDelta(a: number | null, b: number | null): number | null {
  if (a === null || b === null) return null;
  return Math.round((b - a) * 10) / 10;
}

function collectHonestDeltas(
  baselineName: string,
  base: ThreeWayMethodSummary,
  cand: ThreeWayMethodSummary,
  breakdown: readonly ScenarioThreeWayRow[],
  getBase: (r: ScenarioThreeWayRow) => ThreeWayMethodSummary,
): { improvements: string[]; regressions: string[] } {
  const improvements: string[] = [];
  const regressions: string[] = [];

  const covD = ppDelta(base.metrics.decisionCoverage.percent, cand.metrics.decisionCoverage.percent);
  const accD = ppDelta(base.metrics.decisiveAccuracy.percent, cand.metrics.decisiveAccuracy.percent);
  const unsafeD = ppDelta(base.metrics.unsafeCorrectionRate.percent, cand.metrics.unsafeCorrectionRate.percent);
  const trimD = ppDelta(
    base.trimAudit.nonNullNonActionTrimViolations.percent,
    cand.trimAudit.nonNullNonActionTrimViolations.percent,
  );

  if ((accD ?? 0) > 0) improvements.push(`Overall decisive accuracy vs ${baselineName}: +${accD} pp.`);
  if ((covD ?? 0) > 0) improvements.push(`Overall coverage vs ${baselineName}: +${covD} pp.`);
  if ((unsafeD ?? 0) < 0) improvements.push(`Unsafe correction rate vs ${baselineName}: ${unsafeD} pp.`);
  if ((trimD ?? 0) < 0) {
    improvements.push(
      `Non-action trim violations eliminated vs ${baselineName} (${base.trimAudit.nonNullNonActionTrimViolations.numerator} -> ${cand.trimAudit.nonNullNonActionTrimViolations.numerator}).`,
    );
  }

  if ((accD ?? 0) < 0) regressions.push(`Overall decisive accuracy vs ${baselineName}: ${accD} pp.`);
  if ((covD ?? 0) < 0) regressions.push(`Overall coverage vs ${baselineName}: ${covD} pp.`);
  if ((unsafeD ?? 0) > 0) regressions.push(`Unsafe correction rate vs ${baselineName}: +${unsafeD} pp.`);

  for (const row of breakdown) {
    const bRow = getBase(row);
    const rAcc = ppDelta(bRow.metrics.decisiveAccuracy.percent, row.v21.metrics.decisiveAccuracy.percent);
    const rCov = ppDelta(bRow.metrics.decisionCoverage.percent, row.v21.metrics.decisionCoverage.percent);
    const rUnsafe = ppDelta(bRow.metrics.unsafeCorrectionRate.percent, row.v21.metrics.unsafeCorrectionRate.percent);
    const rFalseCorr = ppDelta(bRow.metrics.falseCorrectionRate.percent, row.v21.metrics.falseCorrectionRate.percent);
    const rFalseHold = ppDelta(bRow.metrics.falseHoldMissedShiftRate.percent, row.v21.metrics.falseHoldMissedShiftRate.percent);
    const rSafeAbst = ppDelta(bRow.metrics.safeAbstentionRate.percent, row.v21.metrics.safeAbstentionRate.percent);
    const rUnnec = ppDelta(bRow.metrics.unnecessaryAbstentionRate.percent, row.v21.metrics.unnecessaryAbstentionRate.percent);

    if ((rAcc ?? 0) < -0.05) regressions.push(`[${row.label}] Decisive accuracy vs ${baselineName} (${rAcc} pp)`);
    if ((rCov ?? 0) < -0.05 && row.v21.metrics.actionableCount > 0) {
      regressions.push(`[${row.label}] Actionable coverage vs ${baselineName} (${rCov} pp)`);
    }
    if ((rUnsafe ?? 0) > 0.05) regressions.push(`[${row.label}] Unsafe corrections vs ${baselineName} (+${rUnsafe} pp)`);
    if ((rFalseCorr ?? 0) > 0.05) regressions.push(`[${row.label}] False corrections vs ${baselineName} (+${rFalseCorr} pp)`);
    if ((rFalseHold ?? 0) > 0.05) regressions.push(`[${row.label}] False HOLD misses vs ${baselineName} (+${rFalseHold} pp)`);
    if ((rSafeAbst ?? 0) < -0.05) regressions.push(`[${row.label}] Safe abstention vs ${baselineName} (${rSafeAbst} pp)`);
    if ((rUnnec ?? 0) > 0.05) regressions.push(`[${row.label}] Unnecessary abstentions vs ${baselineName} (+${rUnnec} pp)`);
  }

  return { improvements, regressions };
}

export function runPhase12CEvaluation(options?: {
  unseenSeeds?: readonly number[];
  robustnessSeeds?: readonly number[];
  referenceToleranceUrad?: number;
  project?: OpticalProject;
  executedAtIso?: string;
}): Phase12CReportBundle {
  const unseenSeeds = options?.unseenSeeds ?? PHASE12C_FRESH_UNSEEN_SEEDS;
  const robustnessSeeds = options?.robustnessSeeds ?? PHASE12C_ROBUSTNESS_SEEDS;
  const tol = options?.referenceToleranceUrad ?? FROZEN_VALIDATION_CONFIG.primaryReferenceToleranceUrad;
  const project = options?.project ?? SYNTHETIC_PROJECTS[0];
  const executedAtIso = options?.executedAtIso ?? new Date().toISOString();

  const auditTracker = {
    forbiddenAttempts: 0,
    accessedObservableFields: new Set<string>(),
  };

  const devRaw = generateValidationDataset(
    FROZEN_VALIDATION_CONFIG.devSeeds,
    FROZEN_VALIDATION_CONFIG.scenarios,
    project.focalLengthMm,
  ).map((s) => ({
    key: s.truth.scenarioId as ValidationScenarioId,
    label: s.truth.scenarioLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));
  const devEval = evaluateThreeWayDataset('fresh-unseen', devRaw, tol, project, auditTracker);

  const unseenRaw = generateValidationDataset(
    unseenSeeds,
    FROZEN_VALIDATION_CONFIG.scenarios,
    project.focalLengthMm,
  ).map((s) => ({
    key: s.truth.scenarioId as ValidationScenarioId,
    label: s.truth.scenarioLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));
  const unseenEval = evaluateThreeWayDataset('fresh-unseen', unseenRaw, tol, project, auditTracker);

  const robustRaw = generateAlternativeModelRobustnessSamples(
    robustnessSeeds,
    project.focalLengthMm,
    100,
  ).map((s) => ({
    key: s.regime,
    label: s.regimeLabel,
    truth: s.truth,
    observedFrame: s.observedFrame,
  }));
  const robustEval = evaluateThreeWayDataset('model-shift-robustness', robustRaw, tol, project, auditTracker);

  const vsV1 = collectHonestDeltas('V1', unseenEval.overall.v1, unseenEval.overall.v21, unseenEval.breakdown, (r) => r.v1);
  const vsV2 = collectHonestDeltas('V2', unseenEval.overall.v2, unseenEval.overall.v21, unseenEval.breakdown, (r) => r.v2);
  const robVsV1 = collectHonestDeltas('V1 (Robustness)', robustEval.overall.v1, robustEval.overall.v21, robustEval.breakdown, (r) => r.v1);
  const robVsV2 = collectHonestDeltas('V2 (Robustness)', robustEval.overall.v2, robustEval.overall.v21, robustEval.breakdown, (r) => r.v2);

  return {
    provenanceLabel: FROZEN_VALIDATION_CONFIG.provenanceLabel,
    executedAtIso,
    ruleVersions: {
      v1: FROZEN_VALIDATION_CONFIG.targetRuleVersion,
      v2: METHOD_B_V2_RULE_VERSION,
      v21: METHOD_B_V21_RULE_VERSION,
    },
    v21FrozenThresholds: METHOD_B_V21_FROZEN_THRESHOLDS,
    referenceToleranceUrad: tol,
    zeroLeakageGuard: {
      proxyGuardedEvaluations: (devRaw.length + unseenRaw.length + robustRaw.length) * 3,
      forbiddenReadAttempts: auditTracker.forbiddenAttempts,
    },
    devBenchmarkSummary: {
      seeds: FROZEN_VALIDATION_CONFIG.devSeeds,
      totalCases: devRaw.length,
      ...devEval.overall,
    },
    freshUnseenSummary: {
      seeds: unseenSeeds,
      totalCases: unseenRaw.length,
      ...unseenEval.overall,
      scenarioBreakdown: unseenEval.breakdown,
    },
    alternativeModelRobustnessSummary: {
      seeds: robustnessSeeds,
      totalCases: robustRaw.length,
      ...robustEval.overall,
      regimeBreakdown: robustEval.breakdown,
    },
    improvementsV21VsV1: [...vsV1.improvements, ...robVsV1.improvements],
    improvementsV21VsV2: [...vsV2.improvements, ...robVsV2.improvements],
    regressionsV21VsV1: [...vsV1.regressions, ...robVsV1.regressions],
    regressionsV21VsV2: [...vsV2.regressions, ...robVsV2.regressions],
    freshUnseenCases: unseenEval.rows,
    robustnessCases: robustEval.rows,
  };
}

function csvCell(v: string | number | boolean | null): string {
  if (v === null || v === undefined) return 'UNAVAILABLE';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportPhase12CCasesCsv(rows: readonly EvaluatedCaseRow[], title: string): string {
  const header = [
    `# ${title}`,
    `# Provenance: ${FROZEN_VALIDATION_CONFIG.provenanceLabel}`,
    `# Rows: ${rows.length}`,
  ];
  const cols = [
    'suite',
    'case_id',
    'seed',
    'scenario_or_regime',
    'oracle_class',
    'true_angular_err_urad',
    'true_channel_fault',
    'obs_total_err_urad',
    'obs_brightness_pct',
    'obs_rx_power_dbm',
    'obs_scintillation',
    'v1_decision',
    'v1_trim_violation',
    'v2_decision',
    'v2_trim_violation',
    'v21_decision',
    'v21_trim_violation',
  ];
  const body = rows.map((r) =>
    [
      r.suite,
      r.caseId,
      r.seed,
      r.regimeOrScenario,
      r.oracleClass,
      r.trueAngularErrUrad,
      r.trueChannelFault,
      r.obsTotalErrUrad,
      r.obsBrightnessPct,
      r.obsRxPowerDbm,
      r.obsScintillation,
      r.v1Decision,
      r.v1TrimViolation,
      r.v2Decision,
      r.v2TrimViolation,
      r.v21Decision,
      r.v21TrimViolation,
    ]
      .map(csvCell)
      .join(','),
  );
  return [...header, cols.join(','), ...body].join('\r\n');
}

function fmtMetric(r: { numerator: number; denominator: number; percent: number | null }): string {
  if (r.percent === null) return `N/A (${r.numerator}/${r.denominator})`;
  return `${r.percent.toFixed(1)}% (${r.numerator}/${r.denominator})`;
}

export function buildPhase12CMarkdownReport(bundle: Phase12CReportBundle): string {
  const u = bundle.freshUnseenSummary;
  const r = bundle.alternativeModelRobustnessSummary;
  const lines: string[] = [
    '# OptiAlign — Phase 12C V1 vs. V2 vs. V2.1 Validation & Robustness Report',
    '',
    `> **PROVENANCE NOTICE:** \`${bundle.provenanceLabel}\``,
    '> Method B V2.1 constants were tuned strictly on dev seeds `8101–8102`, frozen prior to fresh unseen evaluation (`9501–9505`, strictly excluding `8101–8102`, `9101–9105`, `9201–9205`, and `9301–9400`), and stress-tested under alternative link-budget, miscalibration, and nonlinear attenuation models (`9601–9603`).',
    '',
    '---',
    '',
    '## 1. Fresh Unseen Standard Benchmark (`9501–9505`, `N = 5,500`)',
    '',
    `Proxy zero-leakage checks: **${bundle.zeroLeakageGuard.proxyGuardedEvaluations}** (\`forbiddenReadAttempts = ${bundle.zeroLeakageGuard.forbiddenReadAttempts}\`).`,
    '',
    '| Metric | V1 (`v0.4.0`) | V2 (`v2.0.0-exp`) | V2.1 (`v2.1.0-exp`) |',
    '|---|---|---|---|',
    `| Decision Coverage (All) | ${u.v1.metrics.decisionCoverage.display} | ${u.v2.metrics.decisionCoverage.display} | ${u.v21.metrics.decisionCoverage.display} |`,
    `| Actionable Coverage | ${u.v1.metrics.actionableDecisionCoverage.display} | ${u.v2.metrics.actionableDecisionCoverage.display} | ${u.v21.metrics.actionableDecisionCoverage.display} |`,
    `| Decisive Accuracy | ${u.v1.metrics.decisiveAccuracy.display} | ${u.v2.metrics.decisiveAccuracy.display} | ${u.v21.metrics.decisiveAccuracy.display} |`,
    `| Unsafe Correction Rate | ${u.v1.metrics.unsafeCorrectionRate.display} | ${u.v2.metrics.unsafeCorrectionRate.display} | ${u.v21.metrics.unsafeCorrectionRate.display} |`,
    `| False Correction Rate | ${u.v1.metrics.falseCorrectionRate.display} | ${u.v2.metrics.falseCorrectionRate.display} | ${u.v21.metrics.falseCorrectionRate.display} |`,
    `| False HOLD Missed Shifts | ${u.v1.metrics.falseHoldMissedShiftRate.display} | ${u.v2.metrics.falseHoldMissedShiftRate.display} | ${u.v21.metrics.falseHoldMissedShiftRate.display} |`,
    `| Safe Abstention Rate | ${u.v1.metrics.safeAbstentionRate.display} | ${u.v2.metrics.safeAbstentionRate.display} | ${u.v21.metrics.safeAbstentionRate.display} |`,
    `| Unnecessary Abstention | ${u.v1.metrics.unnecessaryAbstentionRate.display} | ${u.v2.metrics.unnecessaryAbstentionRate.display} | ${u.v21.metrics.unnecessaryAbstentionRate.display} |`,
    `| Non-Action Non-Null Trim Violations | ${fmtMetric(u.v1.trimAudit.nonNullNonActionTrimViolations)} | ${fmtMetric(u.v2.trimAudit.nonNullNonActionTrimViolations)} | ${fmtMetric(u.v21.trimAudit.nonNullNonActionTrimViolations)} |`,
    `| Non-Action Nonzero Trim Violations | ${fmtMetric(u.v1.trimAudit.nonzeroNonActionTrimViolations)} | ${fmtMetric(u.v2.trimAudit.nonzeroNonActionTrimViolations)} | ${fmtMetric(u.v21.trimAudit.nonzeroNonActionTrimViolations)} |`,
    '',
    '### Scenario-Wise Summary (`9501–9505`, `N = 500` Each)',
    '| Scenario | V1 Cov / Acc | V2 Cov / Acc | V2.1 Cov / Acc | V2.1 Unsafe Corr | V2.1 Unnec Abst. |',
    '|---|---|---|---|---|---|',
  ];

  for (const row of u.scenarioBreakdown) {
    lines.push(
      `| ${row.label} | ${fmtMetric(row.v1.metrics.decisionCoverage)} / ${fmtMetric(row.v1.metrics.decisiveAccuracy)} | ${fmtMetric(row.v2.metrics.decisionCoverage)} / ${fmtMetric(row.v2.metrics.decisiveAccuracy)} | ${fmtMetric(row.v21.metrics.decisionCoverage)} / ${fmtMetric(row.v21.metrics.decisiveAccuracy)} | ${fmtMetric(row.v21.metrics.unsafeCorrectionRate)} | ${fmtMetric(row.v21.metrics.unnecessaryAbstentionRate)} |`,
    );
  }

  lines.push(
    '',
    '---',
    '',
    `## 2. Independent Alternative-Model Robustness Stress (\`${r.seeds.join(', ')}\`, \`N = ${r.totalCases}\`)`,
    '',
    '| Metric | V1 | V2 | V2.1 |',
    '|---|---|---|---|',
    `| Decision Coverage | ${fmtMetric(r.v1.metrics.decisionCoverage)} | ${fmtMetric(r.v2.metrics.decisionCoverage)} | ${fmtMetric(r.v21.metrics.decisionCoverage)} |`,
    `| Decisive Accuracy | ${fmtMetric(r.v1.metrics.decisiveAccuracy)} | ${fmtMetric(r.v2.metrics.decisiveAccuracy)} | ${fmtMetric(r.v21.metrics.decisiveAccuracy)} |`,
    `| Unsafe Correction Rate | ${fmtMetric(r.v1.metrics.unsafeCorrectionRate)} | ${fmtMetric(r.v2.metrics.unsafeCorrectionRate)} | ${fmtMetric(r.v21.metrics.unsafeCorrectionRate)} |`,
    `| Unnecessary Abstention | ${fmtMetric(r.v1.metrics.unnecessaryAbstentionRate)} | ${fmtMetric(r.v2.metrics.unnecessaryAbstentionRate)} | ${fmtMetric(r.v21.metrics.unnecessaryAbstentionRate)} |`,
    `| Non-Action Trim Violations | ${fmtMetric(r.v1.trimAudit.nonNullNonActionTrimViolations)} | ${fmtMetric(r.v2.trimAudit.nonNullNonActionTrimViolations)} | ${fmtMetric(r.v21.trimAudit.nonNullNonActionTrimViolations)} |`,
    '',
    '| Stress Regime (`N = 300` Each) | V1 Cov / Acc / Unsafe | V2 Cov / Acc / Unsafe | V2.1 Cov / Acc / Unsafe |',
    '|---|---|---|---|',
  );

  for (const row of r.regimeBreakdown) {
    lines.push(
      `| ${row.label} | ${fmtMetric(row.v1.metrics.decisionCoverage)} / ${fmtMetric(row.v1.metrics.decisiveAccuracy)} / ${fmtMetric(row.v1.metrics.unsafeCorrectionRate)} | ${fmtMetric(row.v2.metrics.decisionCoverage)} / ${fmtMetric(row.v2.metrics.decisiveAccuracy)} / ${fmtMetric(row.v2.metrics.unsafeCorrectionRate)} | ${fmtMetric(row.v21.metrics.decisionCoverage)} / ${fmtMetric(row.v21.metrics.decisiveAccuracy)} / ${fmtMetric(row.v21.metrics.unsafeCorrectionRate)} |`,
    );
  }

  lines.push('', '---', '', '## 3. Honest Regressions Reported (Unfiltered)');
  lines.push('### V2.1 vs V1 Regressions');
  if (bundle.regressionsV21VsV1.length === 0) lines.push('- None.');
  else bundle.regressionsV21VsV1.forEach((x) => lines.push(`- ${x}`));
  lines.push('', '### V2.1 vs V2 Regressions');
  if (bundle.regressionsV21VsV2.length === 0) lines.push('- None.');
  else bundle.regressionsV21VsV2.forEach((x) => lines.push(`- ${x}`));

  return lines.join('\n') + '\n';
}
