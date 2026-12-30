import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SYNTHETIC_PROJECTS } from '../src/data/syntheticExperiments.ts';
import type { TelemetryFrame } from '../src/types/optialign.ts';
import { evaluateDecision } from '../src/utils/decisionEngine.ts';
import {
  computeObservableRxDeficitDb,
  evaluateDecisionV2,
  METHOD_B_V2_RULE_VERSION,
} from '../src/utils/decisionEngineV2.ts';
import { FROZEN_VALIDATION_CONFIG } from '../src/validation/frozenValidationConfig.ts';
import {
  createGuardedObservableFrame,
  LabelLeakageError,
} from '../src/validation/independentValidator.ts';
import {
  PHASE12B_FRESH_UNSEEN_SEEDS,
  runV1VsV2Evaluation,
} from '../src/validation/v1VsV2Comparator.ts';

describe('OptiAlign Phase 12B Experimental Method B v2 & v1/v2 Comparison', () => {
  const project = SYNTHETIC_PROJECTS[0];

  const baseFrame: TelemetryFrame = {
    tSec: 10.0,
    pitchErrUrad: 2.0,
    yawErrUrad: 95.0,
    totalAngularErrUrad: 95.02,
    fsmPitchCmdUrad: 0,
    fsmYawCmdUrad: 0,
    qpdOffsetXUm: 33.25,
    qpdOffsetYUm: 0.7,
    rxPowerDbm: -20.8,
    scintillationIndex: 0.08,
    trackingState: 'DEGRADED',
    dataValid: true,
    relativeBrightnessPct: 86.0,
    markerObservationUrad: 2.0,
    expectedBrightnessPct: 86.0,
    expectedMarkerUrad: 0,
    obstructionActive: false,
    observationAvailable: true,
  };

  it('keeps Method B v1 untouched while fixing pure-yaw shifts in v2 via pitch-marker consistency', () => {
    // v1 still triggers axisMismatch -> INSPECT on pure yaw shift (preserved baseline)
    const v1Eval = evaluateDecision(baseFrame, project);
    assert.equal(v1Eval.decisionState, 'INSPECT');

    // v2 confirms |markerObs - pitchErrUrad| = 0 < 20 and issues CORRECTION SUGGESTED
    const v2Eval = evaluateDecisionV2(createGuardedObservableFrame(baseFrame), project);
    assert.equal(v2Eval.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(v2Eval.evidenceState, 'Sufficient evidence');

    // Genuine intra-pitch divergence (marker vs pitchErrUrad >= 20) still flags INSPECT
    const conflictingPitch: TelemetryFrame = {
      ...baseFrame,
      yawErrUrad: 0,
      pitchErrUrad: 30,
      totalAngularErrUrad: 30,
      markerObservationUrad: 4,
    };
    const v2Conflict = evaluateDecisionV2(createGuardedObservableFrame(conflictingPitch), project);
    assert.equal(v2Conflict.decisionState, 'INSPECT');
    assert.equal(v2Conflict.evidenceState, 'Conflicting observations');
  });

  it('does not treat derived QPD offsets as independent evidence', () => {
    const withNominalQpd = evaluateDecisionV2(createGuardedObservableFrame(baseFrame), project);
    const withZeroQpd: TelemetryFrame = {
      ...baseFrame,
      qpdOffsetXUm: 0,
      qpdOffsetYUm: 0,
    };
    const withoutQpdChange = evaluateDecisionV2(createGuardedObservableFrame(withZeroQpd), project);
    assert.equal(withNominalQpd.decisionState, withoutQpdChange.decisionState);
    assert.equal(withNominalQpd.evidenceState, withoutQpdChange.evidenceState);
  });

  it('detects stray-light link-budget deficit and defers low-brightness partial occlusion', () => {
    // Stray light with 64% brightness and -36.5 dBm Rx power (escapes v1's >=75% box)
    const strayFrame: TelemetryFrame = {
      ...baseFrame,
      pitchErrUrad: 10,
      yawErrUrad: 12,
      totalAngularErrUrad: 15.62,
      markerObservationUrad: 10,
      relativeBrightnessPct: 64.0,
      rxPowerDbm: -36.5,
      scintillationIndex: 0.22,
    };
    assert.ok(computeObservableRxDeficitDb(64.0, 15.62, 0.22, -36.5) >= 6.0);
    const v1Stray = evaluateDecision(strayFrame, project);
    const v2Stray = evaluateDecisionV2(strayFrame, project);
    assert.equal(v1Stray.decisionState, 'HOLD');
    assert.equal(v2Stray.decisionState, 'INSPECT');
    assert.equal(v2Stray.evidenceState, 'Conflicting observations');

    // Low brightness (26%) + large apparent angle (>= 65 urad) defers to VERIFY in v2 rather than unsafe act
    const partialOccluded: TelemetryFrame = {
      ...baseFrame,
      pitchErrUrad: 90,
      yawErrUrad: 45,
      totalAngularErrUrad: 100.62,
      markerObservationUrad: 90,
      relativeBrightnessPct: 26.0,
      rxPowerDbm: -26.5,
      scintillationIndex: 0.08,
    };
    const v1Part = evaluateDecision(partialOccluded, project);
    const v2Part = evaluateDecisionV2(partialOccluded, project);
    assert.equal(v1Part.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(v2Part.decisionState, 'VERIFY');
  });

  it('enforces zero label leakage via Proxy guard and metadata invariance on v2', () => {
    const altMeta: TelemetryFrame = {
      ...baseFrame,
      expectedBrightnessPct: 12,
      expectedMarkerUrad: -250,
    };
    const guarded = createGuardedObservableFrame(baseFrame);
    assert.throws(() => {
      void guarded.expectedBrightnessPct;
    }, LabelLeakageError);

    const a = evaluateDecisionV2(createGuardedObservableFrame(baseFrame), project);
    const b = evaluateDecisionV2(createGuardedObservableFrame(altMeta), project);
    assert.deepEqual(a, b);
  });

  it('evaluates frozen v2 reproducibly on fresh unseen seeds 9201-9205 disjoint from dev & Phase 10 seeds', () => {
    const devSet = new Set(FROZEN_VALIDATION_CONFIG.devSeeds);
    const p10Set = new Set(FROZEN_VALIDATION_CONFIG.heldOutSeeds);
    for (const s of PHASE12B_FRESH_UNSEEN_SEEDS) {
      assert.equal(devSet.has(s), false);
      assert.equal(p10Set.has(s), false);
    }

    const r1 = runV1VsV2Evaluation({
      seeds: PHASE12B_FRESH_UNSEEN_SEEDS,
      executedAtIso: '2026-12-30T14:00:00Z',
    });
    const r2 = runV1VsV2Evaluation({
      seeds: PHASE12B_FRESH_UNSEEN_SEEDS,
      executedAtIso: '2026-12-30T14:00:00Z',
    });
    assert.deepEqual(r1, r2);
    assert.equal(r1.v2RuleVersion, METHOD_B_V2_RULE_VERSION);
    assert.equal(r1.totalCases, 5500);
    assert.equal(r1.zeroLeakageGuard.proxyGuardedEvaluations, 11000);
    assert.equal(r1.zeroLeakageGuard.forbiddenReadAttempts, 0);
  });
});
