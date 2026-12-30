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

  it('models temporary missing-observation dropout followed by recovery while preserving manual full-run toggle', () => {
    const scen = EDUCATIONAL_SCENARIOS.find((s) => s.id === 'missing-observation')!;
    assert.equal(scen.defaults.observationAvailable, true);
    const { frames } = generateSyntheticTelemetry(scen.defaults, project);
    const firstMissingIdx = frames.findIndex((f) => !f.observationAvailable);
    const lastMissingIdx = frames.map((f) => !f.observationAvailable).lastIndexOf(true);

    assert.ok(firstMissingIdx > 0, 'Expected available telemetry before dropout');
    assert.ok(lastMissingIdx >= firstMissingIdx, 'Expected temporary dropout interval');
    assert.ok(lastMissingIdx < frames.length - 1, 'Expected telemetry recovery after dropout');

    for (const frame of frames.slice(0, firstMissingIdx)) {
      assert.equal(frame.observationAvailable, true);
      assert.notEqual(frame.relativeBrightnessPct, null);
    }
    for (const frame of frames.slice(firstMissingIdx, lastMissingIdx + 1)) {
      assert.equal(frame.observationAvailable, false);
      assert.equal(frame.relativeBrightnessPct, null);
      assert.equal(frame.markerObservationUrad, null);
      const rec = buildRecommendation(frame, scen.defaults, project);
      assert.equal(rec.state, 'UNAVAILABLE');
    }
    for (const frame of frames.slice(lastMissingIdx + 1)) {
      assert.equal(frame.observationAvailable, true);
      assert.notEqual(frame.relativeBrightnessPct, null);
    }

    // Manual full-run missing-data toggle must still mark all frames unavailable.
    const manualRun = generateSyntheticTelemetry(
      { ...scen.defaults, observationAvailable: false },
      project,
    );
    assert.ok(manualRun.frames.every((f) => !f.observationAvailable && f.relativeBrightnessPct === null));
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
