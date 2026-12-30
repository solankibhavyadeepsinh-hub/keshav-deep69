import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SYNTHETIC_PROJECTS } from '../src/data/syntheticExperiments.ts';
import type { TelemetryFrame } from '../src/types/optialign.ts';
import { evaluateDecision } from '../src/utils/decisionEngine.ts';
import { evaluateDecisionV2, METHOD_B_V2_RULE_VERSION } from '../src/utils/decisionEngineV2.ts';
import { evaluateDecisionV21, METHOD_B_V21_RULE_VERSION } from '../src/utils/decisionEngineV21.ts';
import {
  evaluateDecisionV22,
  evaluateDecisionV22Balanced,
  METHOD_B_V22_RULE_VERSION,
} from '../src/utils/decisionEngineV22.ts';
import {
  createGuardedObservableFrame,
  LabelLeakageError,
} from '../src/validation/independentValidator.ts';
import {
  evaluateV2SafeTrimControl,
  generatePhase12DRobustnessSamples,
  PHASE12D_EXCLUDED_SEEDS,
  PHASE12D_FRESH_STANDARD_SEEDS,
  PHASE12D_ROBUSTNESS_SEEDS,
  runPhase12DComparison,
} from '../src/validation/phase12dComparator.ts';
import {
  hasNonNullNonActionTrim,
  hasNonZeroNonActionTrim,
} from '../src/validation/v1V2V21Comparator.ts';

describe('OptiAlign Phase 12D Safety-First Candidate (V2.2) & Control', () => {
  const project = SYNTHETIC_PROJECTS[0];

  const nominalFrame: TelemetryFrame = {
    tSec: 12.0,
    pitchErrUrad: 6.0,
    yawErrUrad: -8.0,
    totalAngularErrUrad: 10.0,
    fsmPitchCmdUrad: 0,
    fsmYawCmdUrad: 0,
    qpdOffsetXUm: -2.8,
    qpdOffsetYUm: 2.1,
    rxPowerDbm: -19.0,
    scintillationIndex: 0.08,
    trackingState: 'ALIGNED',
    dataValid: true,
    relativeBrightnessPct: 88.0,
    markerObservationUrad: 6.0,
    expectedBrightnessPct: 88.0,
    expectedMarkerUrad: 0,
    obstructionActive: false,
    observationAvailable: true,
  };

  it('keeps frozen rule versions and V1/V2/V2.1 baseline intact', () => {
    assert.equal(METHOD_B_V2_RULE_VERSION, 'optialign-rules-v2.0.0-exp');
    assert.equal(METHOD_B_V21_RULE_VERSION, 'optialign-rules-v2.1.0-exp');
    assert.equal(METHOD_B_V22_RULE_VERSION, 'optialign-rules-v2.2.0-exp');

    const v1 = evaluateDecision(nominalFrame, project);
    const v2 = evaluateDecisionV2(nominalFrame, project);
    const v21 = evaluateDecisionV21(nominalFrame, project);
    const v22 = evaluateDecisionV22(nominalFrame, project);
    assert.equal(v1.decisionState, 'HOLD');
    assert.equal(v2.decisionState, 'HOLD');
    assert.equal(v21.decisionState, 'HOLD');
    assert.equal(v22.decisionState, 'HOLD');
  });

  it('enforces null non-action trims across Control, V2.2-65, and V2.2-62', () => {
    const verifyFogFrame: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 90,
      yawErrUrad: 0,
      totalAngularErrUrad: 90,
      markerObservationUrad: 90,
      relativeBrightnessPct: 52.0,
      rxPowerDbm: -22.2,
    };
    const inspectConflictFrame: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 100,
      yawErrUrad: 0,
      totalAngularErrUrad: 100,
      markerObservationUrad: 5,
      relativeBrightnessPct: 80.0,
    };
    const noDataFrame: TelemetryFrame = {
      ...nominalFrame,
      observationAvailable: false,
      relativeBrightnessPct: null,
      markerObservationUrad: null,
    };

    for (const frame of [nominalFrame, verifyFogFrame, inspectConflictFrame, noDataFrame]) {
      for (const evaluator of [
        evaluateV2SafeTrimControl,
        evaluateDecisionV22,
        evaluateDecisionV22Balanced,
      ]) {
        const res = evaluator(frame, project);
        assert.equal(hasNonNullNonActionTrim(res), false);
        assert.equal(hasNonZeroNonActionTrim(res), false);
      }
    }
  });

  it('preserves pure-yaw observability while deferring quadratic fog and piecewise fading to VERIFY', () => {
    // Healthy pure-yaw misalignment >= 35 urad with matching pitch marker and >= 65% brightness
    const pureYawFrame: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 3.0,
      yawErrUrad: 85.0,
      totalAngularErrUrad: 85.05,
      markerObservationUrad: 3.1,
      relativeBrightnessPct: 82.0,
      rxPowerDbm: -20.8,
      scintillationIndex: 0.08,
    };
    const yawEval = evaluateDecisionV22(pureYawFrame, project);
    assert.equal(yawEval.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(yawEval.yawTrimUrad, -85);

    // Quadratic fog leakage case (45% <= B < 65%): Control acts, V2.2-65 defers safely
    const fogUnsafeHoldFrame: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: -12.0,
      yawErrUrad: 6.0,
      totalAngularErrUrad: 13.4,
      markerObservationUrad: -11.9,
      relativeBrightnessPct: 55.0,
      rxPowerDbm: -21.5,
      scintillationIndex: 0.11,
    };
    assert.equal(evaluateV2SafeTrimControl(fogUnsafeHoldFrame, project).decisionState, 'HOLD');
    assert.equal(evaluateDecisionV22(fogUnsafeHoldFrame, project).decisionState, 'VERIFY');

    // Piecewise fading case (0.25 <= scint < 0.35): must defer to VERIFY
    const fadingFrame: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 38.0,
      yawErrUrad: 12.0,
      totalAngularErrUrad: 39.85,
      markerObservationUrad: 38.0,
      relativeBrightnessPct: 76.0,
      rxPowerDbm: -20.5,
      scintillationIndex: 0.28,
    };
    assert.equal(evaluateDecisionV22(fadingFrame, project).decisionState, 'VERIFY');
  });

  it('ignores hidden truth labels and derived QPD offsets', () => {
    const mutatedA: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 60,
      yawErrUrad: 0,
      totalAngularErrUrad: 60,
      markerObservationUrad: 60,
      qpdOffsetXUm: 0,
      qpdOffsetYUm: 0,
      expectedBrightnessPct: 10,
      expectedMarkerUrad: 999,
    };
    const mutatedB: TelemetryFrame = {
      ...mutatedA,
      qpdOffsetXUm: 145,
      qpdOffsetYUm: -120,
      expectedBrightnessPct: 99,
      expectedMarkerUrad: -888,
    };

    const resA = evaluateDecisionV22(mutatedA, project);
    const resB = evaluateDecisionV22(mutatedB, project);
    assert.equal(resA.decisionState, resB.decisionState);
    assert.equal(resA.pitchTrimUrad, resB.pitchTrimUrad);
    assert.equal(resA.yawTrimUrad, resB.yawTrimUrad);

    const guarded = createGuardedObservableFrame(mutatedA);
    assert.equal(evaluateDecisionV22(guarded, project).decisionState, 'CORRECTION SUGGESTED');
    assert.throws(
      () => (guarded as unknown as { expectedMarkerUrad: number }).expectedMarkerUrad,
      LabelLeakageError,
    );
  });

  it('keeps Phase 12D seeds strictly disjoint from all excluded prior seeds', () => {
    const excluded = new Set(PHASE12D_EXCLUDED_SEEDS);
    for (const s of [...PHASE12D_FRESH_STANDARD_SEEDS, ...PHASE12D_ROBUSTNESS_SEEDS]) {
      assert.equal(excluded.has(s), false, `Seed ${s} collided with excluded seeds`);
    }
    assert.equal(excluded.has(9701), true);
    assert.equal(excluded.has(9730), true);
    assert.equal(excluded.has(9801), true);
    assert.equal(excluded.has(9850), true);
  });

  it('eliminates duplicate robustness case IDs using full regime identifiers', () => {
    const robSamples = generatePhase12DRobustnessSamples(
      PHASE12D_ROBUSTNESS_SEEDS,
      project.focalLengthMm,
      100,
    );
    const uniqueIds = new Set(robSamples.map((s) => s.truth.caseId));
    assert.equal(robSamples.length, 1800);
    assert.equal(uniqueIds.size, 1800);
  });

  it('verifies end-to-end Phase 12D safety-first improvements and zero leakage on fresh unseen seeds', () => {
    const bundle = runPhase12DComparison();
    assert.equal(bundle.excludedSeedsVerifiedDisjoint, true);
    assert.equal(bundle.zeroLeakageGuard.forbiddenReadAttempts, 0);
    assert.equal(bundle.freshStandardSummary.duplicateCaseIds, 0);
    assert.equal(bundle.robustnessSummary.duplicateCaseIds, 0);

    // Zero trim violations across all methods
    assert.equal(bundle.freshStandardSummary.control.trimAudit.nonNullNonActionTrimViolations.numerator, 0);
    assert.equal(bundle.freshStandardSummary.v22Safe65.trimAudit.nonNullNonActionTrimViolations.numerator, 0);
    assert.equal(bundle.robustnessSummary.control.trimAudit.nonNullNonActionTrimViolations.numerator, 0);
    assert.equal(bundle.robustnessSummary.v22Safe65.trimAudit.nonNullNonActionTrimViolations.numerator, 0);

    // Primary safety-first candidate reduces both unsafe corrections and unsafe HOLDs to 0
    assert.equal(bundle.freshStandardSummary.v22Safe65.metrics.unsafeCorrectionRate.numerator, 0);
    assert.equal(bundle.freshStandardSummary.v22Safe65.unsafeHoldRate.numerator, 0);
    assert.equal(bundle.robustnessSummary.v22Safe65.metrics.unsafeCorrectionRate.numerator, 0);
    assert.equal(bundle.robustnessSummary.v22Safe65.unsafeHoldRate.numerator, 0);
    assert.ok(
      bundle.robustnessSummary.v22Safe65.totalUnsafeActionRate.numerator <
        bundle.robustnessSummary.control.totalUnsafeActionRate.numerator,
    );
  });
});
