import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EDUCATIONAL_SCENARIOS,
  generateSyntheticTelemetry,
  SYNTHETIC_PROJECTS,
} from '../src/data/syntheticExperiments.ts';
import {
  applyWhatIfModification,
  buildDecisionHistory,
  evaluateDecision,
} from '../src/utils/decisionEngine.ts';
import { evaluateDecisionV22, evaluateDecisionV22Balanced } from '../src/utils/decisionEngineV22.ts';
import type { TelemetryFrame } from '../src/types/optialign.ts';

describe('OptiAlign Phase 3 Explainable Decision Intelligence', () => {
  const project = SYNTHETIC_PROJECTS[0];

  const baseFrame: TelemetryFrame = {
    tSec: 10.0,
    pitchErrUrad: 8.0,
    yawErrUrad: -6.0,
    totalAngularErrUrad: 10.0,
    fsmPitchCmdUrad: -7.4,
    fsmYawCmdUrad: 5.5,
    qpdOffsetXUm: -2.1,
    qpdOffsetYUm: 2.8,
    rxPowerDbm: -18.8,
    scintillationIndex: 0.05,
    trackingState: 'ALIGNED',
    dataValid: true,
    relativeBrightnessPct: 92.0,
    markerObservationUrad: 8.0,
    expectedBrightnessPct: 92.0,
    expectedMarkerUrad: 0,
    obstructionActive: false,
    observationAvailable: true,
  };

  it('produces all 5 demonstration states deterministically from synthetic observations', () => {
    // 1. HOLD
    const holdEval = evaluateDecision(baseFrame, project);
    assert.equal(holdEval.decisionState, 'HOLD');
    assert.equal(holdEval.evidenceState, 'Sufficient evidence');

    // 2. CORRECTION SUGGESTED
    const displaced = applyWhatIfModification({
      ...baseFrame, pitchErrUrad: 145, yawErrUrad: 0, totalAngularErrUrad: 145,
    }, project, {
      markerObservationUrad: 145,
    });
    const corrEval = evaluateDecision(displaced, project);
    assert.equal(corrEval.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(corrEval.evidenceState, 'Sufficient evidence');

    // 3. VERIFY (reduced brightness with nominal alignment)
    const dim = applyWhatIfModification(baseFrame, project, {
      relativeBrightnessPct: 38,
    });
    const verifyEval = evaluateDecision(dim, project);
    assert.equal(verifyEval.decisionState, 'VERIFY');
    assert.equal(verifyEval.evidenceState, 'Limited evidence');

    // 4. INSPECT (simulated obstruction or conflicting observations)
    const obstructed = applyWhatIfModification(baseFrame, project, {
      obstructionActive: true,
    });
    const inspectObst = evaluateDecision(obstructed, project);
    assert.equal(inspectObst.decisionState, 'INSPECT');
    assert.equal(inspectObst.evidenceState, 'Insufficient data');

    const conflicting: TelemetryFrame = {
      ...baseFrame,
      relativeBrightnessPct: 88,
      rxPowerDbm: -33.5,
    };
    const inspectConflict = evaluateDecision(conflicting, project);
    assert.equal(inspectConflict.decisionState, 'INSPECT');
    assert.equal(inspectConflict.evidenceState, 'Conflicting observations');

    // 5. NO DATA (missing observations)
    const missing = applyWhatIfModification(baseFrame, project, {
      observationAvailable: false,
    });
    const noDataEval = evaluateDecision(missing, project);
    assert.equal(noDataEval.decisionState, 'NO DATA');
    assert.equal(noDataEval.evidenceState, 'Insufficient data');
  });

  it('handles invalid numeric inputs safely without throwing or fabricating guidance', () => {
    const invalidBrightness: TelemetryFrame = {
      ...baseFrame,
      relativeBrightnessPct: 145, // out of 0..100 bounds
    };
    const res1 = evaluateDecision(invalidBrightness, project);
    assert.equal(res1.decisionState, 'NO DATA');
    assert.equal(res1.dataValidity, 'INVALID INPUT');

    const nanFrame: TelemetryFrame = {
      ...baseFrame,
      pitchErrUrad: Number.NaN,
    };
    const res2 = evaluateDecision(nanFrame, project);
    assert.equal(res2.decisionState, 'NO DATA');
    assert.equal(res2.dataValidity, 'INVALID INPUT');
  });

  it('preserves original snapshot isolation during What-If modifications', () => {
    const originalSnapshot: TelemetryFrame = { ...baseFrame };
    const frozenJson = JSON.stringify(originalSnapshot);

    const modified = applyWhatIfModification(originalSnapshot, project, {
      relativeBrightnessPct: 28,
    });

    assert.equal(JSON.stringify(originalSnapshot), frozenJson);
    assert.equal(originalSnapshot.relativeBrightnessPct, 92.0);
    assert.equal(modified.relativeBrightnessPct, 28);
    assert.notEqual(
      evaluateDecision(originalSnapshot, project).decisionState,
      evaluateDecision(modified, project).decisionState,
    );
  });

  it('rejects non-finite scintillation before evaluating conflicts', () => {
    for (const scintillationIndex of [NaN, Infinity, -Infinity]) {
      assert.equal(evaluateDecision({ ...baseFrame, scintillationIndex }, project).decisionState, 'NO DATA');
    }
  });

  it('keeps combined readings without enabling blocked or missing frames', () => {
    for (const obstructionActive of [true, false]) {
      const changed = applyWhatIfModification(baseFrame, project, {
        observationAvailable: obstructionActive, obstructionActive,
        markerObservationUrad: 140, relativeBrightnessPct: 81,
      });
      assert.equal(changed.markerObservationUrad, 140);
      assert.equal(changed.relativeBrightnessPct, 81);
      assert.equal(changed.dataValid, false);
      assert.equal(evaluateDecision(changed, project).decisionState, obstructionActive ? 'INSPECT' : 'NO DATA');
    }
  });

  it('keeps measured telemetry independent of marker changes', () => {
    const markerObservationUrad = 145;
    assert.deepEqual(applyWhatIfModification(baseFrame, project, { markerObservationUrad }),
      { ...baseFrame, markerObservationUrad });
  });

  it('checks power at and beyond 150 and yaw independently of reported total', () => {
    for (const totalAngularErrUrad of [149, 150, 200]) {
      assert.equal(evaluateDecision({ ...baseFrame, totalAngularErrUrad, pitchErrUrad: totalAngularErrUrad,
        markerObservationUrad: totalAngularErrUrad, yawErrUrad: 0, relativeBrightnessPct: 75,
        rxPowerDbm: -31 }, project).decisionState, 'INSPECT');
    }
    for (const yawErrUrad of [-85, 85]) {
      assert.equal(evaluateDecision({ ...baseFrame, yawErrUrad }, project).decisionState, 'INSPECT');
    }
  });

  it('allows exactly 10 urad vector discrepancy in both V2.2 profiles without a project', () => {
    for (const evaluate of [evaluateDecisionV22, evaluateDecisionV22Balanced]) {
      assert.equal(evaluate({ ...baseFrame, totalAngularErrUrad: 20 }).decisionState, 'HOLD');
      assert.equal(evaluate({ ...baseFrame, totalAngularErrUrad: 20.1 }).decisionState, 'INSPECT');
    }
  });

  it('synchronizes Decision History transitions across the experiment timeline', () => {
    const markerScen = EDUCATIONAL_SCENARIOS.find((s) => s.id === 'marker-displacement')!;
    const { frames } = generateSyntheticTelemetry(markerScen.defaults, project);
    const history = buildDecisionHistory(frames, project);

    assert.ok(history.length >= 2);
    assert.equal(history[0].tSec, 0);
    assert.ok(history.some((h) => h.decisionState === 'CORRECTION SUGGESTED'));
  });

  it('enforces hidden scenario label isolation in evaluateDecision', () => {
    const obstScen = EDUCATIONAL_SCENARIOS.find((s) => s.id === 'temporary-obstruction')!;
    const { frames } = generateSyntheticTelemetry(obstScen.defaults, project);
    const sample = frames.find((f) => f.obstructionActive)!;

    // Decision engine signature takes ONLY (TelemetryFrame, OpticalProject)
    // and never receives scenario IDs or labels.
    assert.equal('scenario' in sample, false);
    const evalA = evaluateDecision({ ...sample }, project);
    const evalB = evaluateDecision({ ...sample }, project);
    assert.deepEqual(evalA, evalB);
    assert.equal(evalA.decisionState, 'INSPECT');
  });
});
