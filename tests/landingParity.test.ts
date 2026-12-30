import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  APP_VERSION,
  createPresetExperiments,
  SYNTHETIC_PROJECTS,
} from '../src/data/syntheticExperiments.ts';
import { evaluateBrightnessBaseline } from '../src/utils/benchmarkEngine.ts';
import {
  buildLandingDemoFrame,
  SIGNATURE_DEMO_PRESETS,
} from '../src/utils/landingDemoPresets.ts';
import {
  DEFAULT_SIMULATION_ALGORITHM_MODE,
  DEFAULT_SIMULATION_RULE_VERSION,
  evaluateHistoricalOrSelectedAlgorithm,
  evaluateWithSimulationAlgorithm,
  LEGACY_V1_RULE_VERSION,
} from '../src/utils/simulationEngineSelector.ts';

describe('OptiAlign Phase 15 Landing & Workspace Decision Parity', () => {
  const project = SYNTHETIC_PROJECTS[0];

  it('uses Safety-First V2.2-65 as default across landing demo and workspace', () => {
    assert.equal(DEFAULT_SIMULATION_ALGORITHM_MODE, 'v2.2-65');
    assert.equal(DEFAULT_SIMULATION_RULE_VERSION, 'optialign-rules-v2.2.0-exp');
    assert.equal(APP_VERSION, 'v1.0.1');
  });

  it('returns VERIFY with null trims for both 6 urad and 148 urad at 60% brightness under V2.2-65', () => {
    const lowBrightLowMarker = buildLandingDemoFrame({
      brightnessPct: 60,
      markerUrad: 6,
      available: true,
      obstruction: false,
      conflictingMode: false,
    });
    const lowBrightHighMarker = buildLandingDemoFrame({
      brightnessPct: 60,
      markerUrad: 148,
      available: true,
      obstruction: false,
      conflictingMode: false,
    });

    const evalLow = evaluateWithSimulationAlgorithm(
      lowBrightLowMarker,
      project,
      DEFAULT_SIMULATION_ALGORITHM_MODE,
    );
    const evalHigh = evaluateWithSimulationAlgorithm(
      lowBrightHighMarker,
      project,
      DEFAULT_SIMULATION_ALGORITHM_MODE,
    );

    assert.equal(evalLow.decisionState, 'VERIFY');
    assert.equal(evalHigh.decisionState, 'VERIFY');
    assert.equal(evalLow.pitchTrimUrad, null);
    assert.equal(evalLow.yawTrimUrad, null);
    assert.equal(evalHigh.pitchTrimUrad, null);
    assert.equal(evalHigh.yawTrimUrad, null);
  });

  it('demonstrates all five genuine decision states across landing presets with workspace parity', () => {
    const observedStates = new Map<string, string>();
    for (const preset of SIGNATURE_DEMO_PRESETS) {
      const frame = buildLandingDemoFrame({
        brightnessPct: preset.brightnessPct,
        markerUrad: preset.markerUrad,
        available: preset.available,
        obstruction: preset.obstruction,
        conflictingMode: preset.id === 'conflicting',
      });
      const landingEval = evaluateWithSimulationAlgorithm(
        frame,
        project,
        DEFAULT_SIMULATION_ALGORITHM_MODE,
      );
      const workspaceEval = evaluateWithSimulationAlgorithm(
        frame,
        project,
        'v2.2-65',
      );
      assert.deepEqual(landingEval, workspaceEval);
      observedStates.set(preset.id, landingEval.decisionState);
    }

    assert.equal(observedStates.get('nominal-hold'), 'HOLD');
    assert.equal(observedStates.get('reduced-brightness'), 'VERIFY');
    assert.equal(observedStates.get('marker-shift'), 'CORRECTION SUGGESTED');
    assert.equal(observedStates.get('missing-info'), 'NO DATA');
    assert.equal(observedStates.get('conflicting'), 'INSPECT');
  });

  it('keeps ProductShowcase V2.2-65 outputs aligned with workspace and legacy V1 explicitly separated', () => {
    const presets = createPresetExperiments();
    const attenExp = presets[1];
    const attenFrame = attenExp.frames[Math.min(38, attenExp.frames.length - 1)];

    const baselineA = evaluateBrightnessBaseline(attenFrame);
    const v22 = evaluateWithSimulationAlgorithm(
      attenFrame,
      project,
      DEFAULT_SIMULATION_ALGORITHM_MODE,
    );
    const legacyV1 = evaluateHistoricalOrSelectedAlgorithm(
      attenFrame,
      project,
      LEGACY_V1_RULE_VERSION,
    );

    assert.equal(baselineA.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(v22.decisionState, 'VERIFY');
    assert.equal(v22.pitchTrimUrad, null);
    assert.equal(legacyV1.decisionState, 'VERIFY');

    // On the 60% brightness / 6 urad frame, legacy V1 returns HOLD while V2.2-65 returns VERIFY.
    const demo60 = buildLandingDemoFrame({
      brightnessPct: 60,
      markerUrad: 6,
      available: true,
      obstruction: false,
      conflictingMode: false,
    });
    assert.equal(
      evaluateHistoricalOrSelectedAlgorithm(demo60, project, LEGACY_V1_RULE_VERSION).decisionState,
      'HOLD',
    );
    assert.equal(
      evaluateWithSimulationAlgorithm(demo60, project, DEFAULT_SIMULATION_ALGORITHM_MODE).decisionState,
      'VERIFY',
    );
  });
});
