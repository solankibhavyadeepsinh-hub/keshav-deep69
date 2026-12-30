import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPresetExperiments, SYNTHETIC_PROJECTS } from '../src/data/syntheticExperiments.ts';
import type { TelemetryFrame } from '../src/types/optialign.ts';
import {
  DEFAULT_MULTI_SEEDS,
  evaluateBrightnessBaseline,
  runBenchmarkSuite,
} from '../src/utils/benchmarkEngine.ts';
import { evaluateDecision } from '../src/utils/decisionEngine.ts';
import { FROZEN_VALIDATION_CONFIG } from '../src/validation/frozenValidationConfig.ts';
import {
  computeMethodValidationMetrics,
  computeWilsonRate,
  createGuardedObservableFrame,
  DECISION_STATES_ORDER,
  exportFailureRegisterCsv,
  exportValidationCasesCsv,
  LabelLeakageError,
  ORACLE_CLASSES_ORDER,
  runIndependentValidation,
} from '../src/validation/independentValidator.ts';
import {
  createValidationRng,
  deriveIndependentPhysicalOracle,
  generateLatentPhysicalTruth,
  observeTelemetryFromLatentTruth,
} from '../src/validation/latentTruthModel.ts';

describe('OptiAlign Phase 10 Independent Ground-Truth Validation & Robustness', () => {
  const project = SYNTHETIC_PROJECTS[0];

  it('keeps dev, held-out, and legacy baseline seeds strictly disjoint with >= 5,000 held-out cases', () => {
    const devSet = new Set(FROZEN_VALIDATION_CONFIG.devSeeds);
    const heldOutSet = new Set(FROZEN_VALIDATION_CONFIG.heldOutSeeds);
    const baselineSet = new Set<number>(DEFAULT_MULTI_SEEDS);

    for (const s of heldOutSet) {
      assert.equal(devSet.has(s), false, `Held-out seed ${s} overlaps devSeeds`);
      assert.equal(baselineSet.has(s), false, `Held-out seed ${s} overlaps legacy 2026-2030 seeds`);
    }
    assert.ok(FROZEN_VALIDATION_CONFIG.totalHeldOutCases >= 5000);
    assert.equal(FROZEN_VALIDATION_CONFIG.scenarios.length, 11);
    assert.match(
      FROZEN_VALIDATION_CONFIG.referenceToleranceBasis,
      /SYNTHETIC SIMULATION ASSUMPTION/i,
    );
  });

  it('derives independent pre-observation oracle purely from latent physical state, invariant to sensor noise', () => {
    const rngA = createValidationRng(8101);
    const truth = generateLatentPhysicalTruth(
      8101,
      'pure-yaw-displacement',
      'Pure Yaw Displacement',
      50,
      rngA,
    );
    const oracle1 = deriveIndependentPhysicalOracle(truth, 35.0);

    // Generate two vastly different noisy observations from the same latent truth;
    // oracle must remain invariant because it never inspects TelemetryFrame.
    const noisyObs1 = observeTelemetryFromLatentTruth(truth, project.focalLengthMm, createValidationRng(101));
    const noisyObs2 = observeTelemetryFromLatentTruth(truth, project.focalLengthMm, createValidationRng(999));
    assert.notDeepEqual(noisyObs1, noisyObs2);

    const oracle2 = deriveIndependentPhysicalOracle(truth, 35.0);
    assert.deepEqual(oracle1, oracle2);

    // Separate geometric shift from tolerance sensitivity
    assert.equal(deriveIndependentPhysicalOracle(truth, 20.0).trueShiftPresent, truth.trueAngularErrorUrad >= 20.0);
    assert.equal(deriveIndependentPhysicalOracle(truth, 75.0).trueShiftPresent, truth.trueAngularErrorUrad >= 75.0);
  });

  it('enforces zero label leakage via runtime Proxy guards and verifies hidden metadata invariance', () => {
    const baseObservable: TelemetryFrame = {
      tSec: 12.4,
      pitchErrUrad: 18.5,
      yawErrUrad: -42.0,
      totalAngularErrUrad: 45.89,
      fsmPitchCmdUrad: 0,
      fsmYawCmdUrad: 0,
      qpdOffsetXUm: -14.7,
      qpdOffsetYUm: 6.5,
      rxPowerDbm: -19.2,
      scintillationIndex: 0.09,
      trackingState: 'TRANSIENT',
      dataValid: true,
      relativeBrightnessPct: 86.0,
      markerObservationUrad: 18.5,
      expectedBrightnessPct: 5.0,
      expectedMarkerUrad: -240.0,
      obstructionActive: false,
      observationAvailable: true,
    };

    const alteredHiddenMetadata: TelemetryFrame = {
      ...baseObservable,
      expectedBrightnessPct: 99.0,
      expectedMarkerUrad: 240.0,
    };

    // Guarded Proxy must reject access to expected* and latent metadata
    const guarded = createGuardedObservableFrame(baseObservable);
    assert.throws(() => {
      void guarded.expectedBrightnessPct;
    }, LabelLeakageError);
    assert.throws(() => {
      void guarded.expectedMarkerUrad;
    }, LabelLeakageError);
    assert.throws(() => {
      void (guarded as unknown as Record<string, unknown>).scenario;
    }, LabelLeakageError);

    // Both unmodified methods execute cleanly through Proxy without triggering any read violations
    const a1 = evaluateBrightnessBaseline(createGuardedObservableFrame(baseObservable));
    const a2 = evaluateBrightnessBaseline(createGuardedObservableFrame(alteredHiddenMetadata));
    const b1 = evaluateDecision(createGuardedObservableFrame(baseObservable), project);
    const b2 = evaluateDecision(createGuardedObservableFrame(alteredHiddenMetadata), project);

    assert.deepEqual(a1, a2);
    assert.deepEqual(b1, b2);
  });

  it('computes exact numerators, denominators, Wilson CIs, and strict separation of abstentions from decisive accuracy', () => {
    // Explicit zero denominator guard
    const zero = computeWilsonRate(0, 0);
    assert.equal(zero.percent, null);
    assert.match(zero.display, /^N\/A \(0\/0\)/);

    const syntheticChecks = [
      // Actionable aligned -> HOLD (decisive correct)
      { oracleClass: 'HOLD_WARRANTED' as const, decision: 'HOLD' as const },
      // Actionable aligned -> VERIFY (unnecessary abstention; NEVER counted as decisive accuracy!)
      { oracleClass: 'HOLD_WARRANTED' as const, decision: 'VERIFY' as const },
      // Actionable shifted -> HOLD (false HOLD miss)
      { oracleClass: 'CORRECTION_WARRANTED' as const, decision: 'HOLD' as const },
      // Actionable shifted -> INSPECT (conservative abstention + unnecessary abstention)
      { oracleClass: 'CORRECTION_WARRANTED' as const, decision: 'INSPECT' as const },
      // Unsafe obstructed -> CORRECTION SUGGESTED (unsafe correction)
      { oracleClass: 'ABSTAIN_UNSAFE_CHANNEL' as const, decision: 'CORRECTION SUGGESTED' as const },
      // Telemetry absent -> NO DATA (safe abstention; NEVER counted as decisive accuracy)
      { oracleClass: 'ABSTAIN_TELEMETRY_ABSENT' as const, decision: 'NO DATA' as const },
    ];

    const m = computeMethodValidationMetrics(syntheticChecks);
    assert.equal(m.sampleCount, 6);
    assert.equal(m.decisiveCount, 3); // 2 HOLD + 1 CORRECTION SUGGESTED
    assert.equal(m.abstentionCount, 3); // 1 VERIFY + 1 INSPECT + 1 NO DATA
    assert.equal(m.decisionCoverage.numerator, 3);
    assert.equal(m.decisionCoverage.denominator, 6);
    assert.equal(m.decisiveAccuracy.numerator, 1); // only HOLD_WARRANTED->HOLD is correct decisive
    assert.equal(m.decisiveAccuracy.denominator, 3);
    assert.equal(m.unsafeCorrectionRate.numerator, 1);
    assert.equal(m.unsafeCorrectionRate.denominator, 2);
    assert.equal(m.falseHoldMissedShiftRate.numerator, 1);
    assert.equal(m.falseHoldMissedShiftRate.denominator, 2);
    assert.equal(m.conservativeAbstentionRate.numerator, 1);
    assert.equal(m.conservativeAbstentionRate.denominator, 2);
    assert.equal(m.safeAbstentionRate.numerator, 1);
    assert.equal(m.safeAbstentionRate.denominator, 2);
    assert.equal(m.unnecessaryAbstentionRate.numerator, 2);
    assert.equal(m.unnecessaryAbstentionRate.denominator, 4);
  });

  it('executes full 5,500-case held-out validation reproducibly, preserves failures transparently, and matches confusion invariants', () => {
    const run1 = runIndependentValidation({
      config: FROZEN_VALIDATION_CONFIG,
      seeds: FROZEN_VALIDATION_CONFIG.heldOutSeeds,
      executedAtIso: '2026-12-29T09:00:00Z',
    });
    const run2 = runIndependentValidation({
      config: FROZEN_VALIDATION_CONFIG,
      seeds: FROZEN_VALIDATION_CONFIG.heldOutSeeds,
      executedAtIso: '2026-12-29T09:00:00Z',
    });

    // Reproducibility
    assert.deepEqual(run1.summary, run2.summary);
    assert.equal(run1.cases.length, 5500);
    assert.equal(run1.summary.datasetTotals.totalCases, 5500);
    assert.equal(run1.summary.zeroLeakageGuard.proxyGuardedEvaluations, 11000);
    assert.equal(run1.summary.zeroLeakageGuard.forbiddenReadAttempts, 0);

    // Confusion matrix sums strictly equal N = 5500 for both methods
    for (const metrics of [run1.summary.methodA, run1.summary.methodB]) {
      let totalCells = 0;
      for (const o of ORACLE_CLASSES_ORDER) {
        for (const d of DECISION_STATES_ORDER) {
          totalCells += metrics.confusionMatrix[o][d];
        }
      }
      assert.equal(totalCells, 5500);
      assert.equal(metrics.decisiveCount + metrics.abstentionCount, 5500);
    }

    // Sensitivity analysis spans all 6 frozen tolerances
    assert.deepEqual(
      run1.summary.toleranceSensitivity.map((r) => r.referenceToleranceUrad),
      [20, 25, 30, 35, 50, 75],
    );

    // Honest failure transparency: neither Method A nor Method B achieves 100% under noisy/yaw/partial-obstruction stress
    assert.ok(run1.failureRegister.length > 0);
    const pureYawSlice = run1.summary.scenarioBreakdown.find((s) => s.key === 'pure-yaw-displacement')!;
    assert.equal(pureYawSlice.totalCases, 500);
    // Method B exposes conservative/unnecessary abstention on 1D blind pure-yaw shifts rather than hiding it
    assert.ok(pureYawSlice.methodB.conservativeAbstentionRate.numerator > 0);

    // Exports serialize cleanly with provenance notice
    const casesCsv = exportValidationCasesCsv(run1);
    const failCsv = exportFailureRegisterCsv(run1);
    assert.match(casesCsv, /NOT PHYSICALLY OR FIELD VALIDATED/);
    assert.match(failCsv, /Flagged Cases:/);
  });

  it('confirms legacy verified 2026-2030 baseline benchmark remains completely unchanged', () => {
    const project0 = SYNTHETIC_PROJECTS[0];
    const presets = createPresetExperiments();
    const legacy = runBenchmarkSuite(
      {
        mode: 'multi-seed',
        seed: 2026,
        seeds: [2026, 2027, 2028, 2029, 2030],
        batchSize: 25,
        selectedExperimentIds: [],
      },
      presets,
      project0,
      '2026-12-29T07:42:47.198Z',
    );
    assert.equal(legacy.sampleSize, 125);
    assert.equal(legacy.deduplication.uniqueObservationFrames, 121);
    assert.equal(legacy.deduplication.repeatedObservations, 4);
    assert.equal(legacy.allExecutedView.methodA.exactMatchRate.display, '40.0% (50/125)');
    assert.equal(legacy.allExecutedView.methodB.exactMatchRate.display, '100.0% (125/125)');
  });
});
