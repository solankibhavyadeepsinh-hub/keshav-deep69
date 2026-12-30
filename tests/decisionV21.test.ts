import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SYNTHETIC_PROJECTS } from '../src/data/syntheticExperiments.ts';
import type { TelemetryFrame } from '../src/types/optialign.ts';
import { evaluateDecision } from '../src/utils/decisionEngine.ts';
import { evaluateDecisionV2 } from '../src/utils/decisionEngineV2.ts';
import {
  evaluateDecisionV21,
  METHOD_B_V21_RULE_VERSION,
} from '../src/utils/decisionEngineV21.ts';
import { FROZEN_VALIDATION_CONFIG } from '../src/validation/frozenValidationConfig.ts';
import {
  createGuardedObservableFrame,
  LabelLeakageError,
} from '../src/validation/independentValidator.ts';
import { PHASE12B_FRESH_UNSEEN_SEEDS } from '../src/validation/v1VsV2Comparator.ts';
import {
  generateAlternativeModelRobustnessSamples,
  hasNonNullNonActionTrim,
  hasNonZeroNonActionTrim,
  PHASE12C_FRESH_UNSEEN_SEEDS,
  PHASE12C_ROBUSTNESS_SEEDS,
  runPhase12CEvaluation,
} from '../src/validation/v1V2V21Comparator.ts';

describe('OptiAlign Phase 12C Method B V2.1, Trim Contract & Robustness', () => {
  const project = SYNTHETIC_PROJECTS[0];

  const nominalFrame: TelemetryFrame = {
    tSec: 8.0,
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

  it('enforces null trims & residual on VERIFY, INSPECT, NO DATA and zero trims on HOLD', () => {
    // 1. HOLD -> pitchTrimUrad === 0, yawTrimUrad === 0
    const holdEval = evaluateDecisionV21(createGuardedObservableFrame(nominalFrame), project);
    assert.equal(holdEval.decisionState, 'HOLD');
    assert.equal(holdEval.pitchTrimUrad, 0);
    assert.equal(holdEval.yawTrimUrad, 0);
    assert.equal(hasNonZeroNonActionTrim(holdEval), false);

    // 2. VERIFY (low brightness + shifted angle >= 35 -> must still have null trims!)
    const verifyShifted: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 65,
      yawErrUrad: 40,
      totalAngularErrUrad: 76.32,
      markerObservationUrad: 65,
      relativeBrightnessPct: 32.0,
      rxPowerDbm: -24.8,
    };
    // Contrast with V2 which previously leaked nonzero trims onto VERIFY
    const v2Verify = evaluateDecisionV2(verifyShifted, project);
    assert.equal(v2Verify.decisionState, 'VERIFY');
    assert.equal(hasNonNullNonActionTrim(v2Verify), true);

    const v21Verify = evaluateDecisionV21(createGuardedObservableFrame(verifyShifted), project);
    assert.equal(v21Verify.decisionState, 'VERIFY');
    assert.equal(v21Verify.pitchTrimUrad, null);
    assert.equal(v21Verify.yawTrimUrad, null);
    assert.equal(v21Verify.proposedResidualUrad, null);

    // 3. INSPECT (obstruction or conflict) -> strictly null
    const inspectObst = evaluateDecisionV21(
      createGuardedObservableFrame({ ...nominalFrame, obstructionActive: true, relativeBrightnessPct: 0, markerObservationUrad: null }),
      project,
    );
    assert.equal(inspectObst.decisionState, 'INSPECT');
    assert.equal(inspectObst.pitchTrimUrad, null);
    assert.equal(inspectObst.yawTrimUrad, null);
    assert.equal(inspectObst.proposedResidualUrad, null);

    // 4. NO DATA -> strictly null
    const noData = evaluateDecisionV21(
      createGuardedObservableFrame({ ...nominalFrame, observationAvailable: false, relativeBrightnessPct: null, markerObservationUrad: null }),
      project,
    );
    assert.equal(noData.decisionState, 'NO DATA');
    assert.equal(noData.pitchTrimUrad, null);
    assert.equal(noData.yawTrimUrad, null);
    assert.equal(noData.proposedResidualUrad, null);

    // 5. CORRECTION SUGGESTED -> only state permitted nonzero trims
    const corr = evaluateDecisionV21(
      createGuardedObservableFrame({
        ...nominalFrame,
        pitchErrUrad: 4,
        yawErrUrad: 90,
        totalAngularErrUrad: 90.09,
        markerObservationUrad: 4,
        rxPowerDbm: -20.9,
      }),
      project,
    );
    assert.equal(corr.decisionState, 'CORRECTION SUGGESTED');
    assert.ok(corr.yawTrimUrad !== null && corr.yawTrimUrad !== 0);
  });

  it('reduces boundary over-abstention under moderate scintillation while preserving V1 & V2 untouched', () => {
    // High-brightness (78%), scint=0.28, clear aligned (14 urad) or large shift (95 urad)
    const cleanScintAligned: TelemetryFrame = {
      ...nominalFrame,
      relativeBrightnessPct: 78.0,
      scintillationIndex: 0.28,
      rxPowerDbm: -20.2,
    };
    // V2 abstained as VERIFY across all scint>=0.25; V2.1 resolves clear HOLD outside [24,48) boundary
    assert.equal(evaluateDecisionV2(cleanScintAligned, project).decisionState, 'VERIFY');
    assert.equal(evaluateDecisionV21(cleanScintAligned, project).decisionState, 'HOLD');
    // V1 remains completely unchanged
    assert.equal(evaluateDecision(cleanScintAligned, project).decisionState, 'HOLD');

    // Inside ambiguity band [24, 48) with scint=0.28 -> V2.1 safely abstains with null trims
    const boundaryScint: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 26,
      yawErrUrad: 22,
      totalAngularErrUrad: 34.06,
      markerObservationUrad: 26,
      relativeBrightnessPct: 78.0,
      scintillationIndex: 0.28,
      rxPowerDbm: -20.5,
    };
    const v21Bound = evaluateDecisionV21(boundaryScint, project);
    assert.equal(v21Bound.decisionState, 'VERIFY');
    assert.equal(v21Bound.pitchTrimUrad, null);
  });

  it('enforces Proxy zero label leakage and derived QPD non-independence on V2.1', () => {
    const guarded = createGuardedObservableFrame(nominalFrame);
    assert.throws(() => {
      void guarded.expectedBrightnessPct;
    }, LabelLeakageError);

    const shifted: TelemetryFrame = {
      ...nominalFrame,
      pitchErrUrad: 72,
      yawErrUrad: -30,
      totalAngularErrUrad: 78.0,
      markerObservationUrad: 72,
      rxPowerDbm: -20.4,
    };
    const withQpd = evaluateDecisionV21(createGuardedObservableFrame(shifted), project);
    const zeroQpd = evaluateDecisionV21(
      createGuardedObservableFrame({ ...shifted, qpdOffsetXUm: 0, qpdOffsetYUm: 0 }),
      project,
    );
    assert.equal(withQpd.decisionState, zeroQpd.decisionState);
    assert.equal(withQpd.pitchTrimUrad, zeroQpd.pitchTrimUrad);
  });

  it('keeps Phase 12C seeds strictly outside 8101-8102, 9101-9105, 9201-9205, and 9301-9400', () => {
    const forbidden = new Set<number>([
      ...FROZEN_VALIDATION_CONFIG.devSeeds,
      ...FROZEN_VALIDATION_CONFIG.heldOutSeeds,
      ...PHASE12B_FRESH_UNSEEN_SEEDS,
    ]);
    for (const s of [...PHASE12C_FRESH_UNSEEN_SEEDS, ...PHASE12C_ROBUSTNESS_SEEDS]) {
      assert.equal(forbidden.has(s), false, `Seed ${s} overlaps forbidden dev/held-out sets`);
      assert.equal(s >= 9301 && s <= 9400, false, `Seed ${s} falls inside excluded 9301-9400 range`);
    }

    const rob = generateAlternativeModelRobustnessSamples(PHASE12C_ROBUSTNESS_SEEDS, project.focalLengthMm, 10);
    assert.equal(rob.length, 180);
  });

  it('runs three-way V1/V2/V2.1 fresh unseen + alternative-model robustness reproducibly with 0 V2.1 trim violations', () => {
    const b1 = runPhase12CEvaluation({ executedAtIso: '2026-12-30T15:00:00Z' });
    const b2 = runPhase12CEvaluation({ executedAtIso: '2026-12-30T15:00:00Z' });
    assert.deepEqual(b1.freshUnseenSummary, b2.freshUnseenSummary);
    assert.deepEqual(b1.alternativeModelRobustnessSummary, b2.alternativeModelRobustnessSummary);

    assert.equal(b1.ruleVersions.v21, METHOD_B_V21_RULE_VERSION);
    assert.equal(b1.freshUnseenSummary.totalCases, 5500);
    assert.equal(b1.alternativeModelRobustnessSummary.totalCases, 1800);
    assert.equal(b1.zeroLeakageGuard.forbiddenReadAttempts, 0);

    // V2.1 has ZERO non-action trim violations across both suites
    assert.equal(b1.freshUnseenSummary.v21.trimAudit.nonNullNonActionTrimViolations.numerator, 0);
    assert.equal(b1.freshUnseenSummary.v21.trimAudit.nonzeroNonActionTrimViolations.numerator, 0);
    assert.equal(b1.alternativeModelRobustnessSummary.v21.trimAudit.nonNullNonActionTrimViolations.numerator, 0);
    assert.equal(b1.alternativeModelRobustnessSummary.v21.trimAudit.nonzeroNonActionTrimViolations.numerator, 0);

    // Historically, V1 and V2 exhibit non-null trim violations on VERIFY cases
    assert.ok(b1.freshUnseenSummary.v1.trimAudit.nonNullNonActionTrimViolations.numerator > 0);
    assert.ok(b1.freshUnseenSummary.v2.trimAudit.nonNullNonActionTrimViolations.numerator > 0);
  });
});
