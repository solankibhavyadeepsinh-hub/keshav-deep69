import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecommendation,
  createPresetExperiments,
  EDUCATIONAL_SCENARIOS,
  generateSyntheticTelemetry,
  SYNTHETIC_PROJECTS,
} from '../src/data/syntheticExperiments.ts';
import { buildExperimentCsv } from '../src/utils/exportCsv.ts';

describe('OptiAlign Phase 2 Synthetic Simulation Engine', () => {
  const project = SYNTHETIC_PROJECTS[0];

  it('provides all 5 required educational scenarios with repeatable outputs', () => {
    assert.equal(EDUCATIONAL_SCENARIOS.length, 5);
    const ids = EDUCATIONAL_SCENARIOS.map((s) => s.id);
    assert.deepEqual(ids, [
      'stable-observation',
      'reduced-brightness',
      'marker-displacement',
      'temporary-obstruction',
      'missing-observation',
    ]);

    for (const scen of EDUCATIONAL_SCENARIOS) {
      const runA = generateSyntheticTelemetry(scen.defaults, project);
      const runB = generateSyntheticTelemetry(scen.defaults, project);
      assert.deepEqual(runA.frames, runB.frames);
      assert.deepEqual(runA.events, runB.events);
    }
  });

  it('honors configurable experiment duration between 10s and 60s', () => {
    const shortRun = generateSyntheticTelemetry({ durationSec: 12 }, project);
    assert.equal(shortRun.frames.length, 61);
    assert.equal(shortRun.frames[shortRun.frames.length - 1].tSec, 12);

    const longRun = generateSyntheticTelemetry({ durationSec: 46 }, project);
    assert.equal(longRun.frames.length, 231);
    assert.equal(longRun.frames[longRun.frames.length - 1].tSec, 46);
  });

  it('models temporary obstruction with 0% brightness and suspended marker observation', () => {
    const scen = EDUCATIONAL_SCENARIOS.find((s) => s.id === 'temporary-obstruction')!;
    const { frames } = generateSyntheticTelemetry(scen.defaults, project);
    const obstructedFrames = frames.filter((f) => f.obstructionActive);
    assert.ok(obstructedFrames.length > 0);
    for (const frame of obstructedFrames) {
      assert.equal(frame.relativeBrightnessPct, 0);
      assert.equal(frame.markerObservationUrad, null);
      const rec = buildRecommendation(frame, scen.defaults, project);
      assert.equal(rec.state, 'UNAVAILABLE');
    }
  });

  it('reports null brightness and marker observations when observation data is missing', () => {
    const scen = EDUCATIONAL_SCENARIOS.find((s) => s.id === 'missing-observation')!;
    const { frames } = generateSyntheticTelemetry(scen.defaults, project);
    const missingFrames = frames.filter((f) => !f.observationAvailable);
    assert.ok(missingFrames.length > 0);
    for (const frame of missingFrames) {
      assert.equal(frame.relativeBrightnessPct, null);
      assert.equal(frame.markerObservationUrad, null);
      const rec = buildRecommendation(frame, scen.defaults, project);
      assert.equal(rec.state, 'UNAVAILABLE');
    }
  });

  it('exports synthetic observations as CSV with explicit UNAVAILABLE markers', () => {
    const presets = createPresetExperiments();
    const missingPreset = presets.find((p) => p.profile.scenario === 'missing-observation')!;
    const csv = buildExperimentCsv(missingPreset);
    assert.match(csv, /^# OptiAlign Synthetic Observation Export/);
    assert.match(csv, /timestamp_s,scenario,observation_available/);
    assert.match(csv, /UNAVAILABLE/);
  });
});
