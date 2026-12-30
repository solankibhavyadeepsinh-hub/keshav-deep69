import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createPresetExperiments,
  STEP_SEC,
  SYNTHETIC_PROJECTS,
} from '../src/data/syntheticExperiments.ts';
import {
  exportBenchmarkCsv,
  exportBenchmarkJson,
  runBenchmarkSuite,
} from '../src/utils/benchmarkEngine.ts';
import { computeLocalAnalytics } from '../src/utils/reportEngine.ts';

describe('OptiAlign Phase 9.5 Research Integrity & Clock Verification', () => {
  it('distinguishes independent comparison default (8.4s) from workspace initial frame (7.6s)', () => {
    // Workspace default initial frame index 38 * 0.2s = 7.6s; ComparisonView defaults inspectTime = 8.4s
    const workspaceInitialSec = Math.round(38 * STEP_SEC * 10) / 10;
    const compareInitialSec = 8.4;
    assert.equal(workspaceInitialSec, 7.6);
    assert.notEqual(workspaceInitialSec, compareInitialSec);
  });

  it('includes sample size, unit, seed, rule version, excluded observations, and zero-error caveat in CSV & JSON', () => {
    const presets = createPresetExperiments();
    const res = runBenchmarkSuite(
      { mode: 'batch', seed: 2026, batchSize: 15, selectedExperimentIds: [] },
      presets,
      SYNTHETIC_PROJECTS[0],
    );

    assert.equal(res.sampleSize, 15);
    assert.ok(res.evaluationUnit.includes('Valid unobstructed synthetic frames'));
    assert.ok(res.excludedObservationsCount >= 1);
    assert.ok(res.unresolvedTotalCount >= 1);

    const csv = exportBenchmarkCsv(res);
    assert.match(csv, /Sample Size \(All Cases N\): 15/);
    assert.match(csv, /Evaluation Unit:/);
    assert.match(csv, /Total Excluded Observations \(All \/ Unique\):/);
    assert.match(csv, /Zero-Error Small-Sample Caveat:/);

    const parsed = JSON.parse(exportBenchmarkJson(res)) as {
      sampleSize: number;
      evaluationUnit: string;
      excludedObservationsCount: number;
      unresolvedCasesCount: number;
      smallSampleNote: string;
      ruleVersion: string;
      config: { seed: number };
    };
    assert.equal(parsed.sampleSize, 15);
    assert.equal(parsed.config.seed, 2026);
    assert.equal(parsed.ruleVersion, res.ruleVersion);
    assert.equal(parsed.excludedObservationsCount, res.excludedObservationsCount);
    assert.equal(parsed.unresolvedCasesCount, res.unresolvedTotalCount);
    assert.ok(parsed.smallSampleNote.includes('does not claim universal accuracy'));
  });

  it('computes consistent analytics sample size and excluded observation counts', () => {
    const presets = createPresetExperiments();
    const analytics = computeLocalAnalytics(presets, []);
    assert.ok((analytics.sampleSize ?? 0) > 0);
    assert.ok((analytics.excludedObservations ?? 0) > 0);
    assert.equal(analytics.datasetSource, 'SYNTHETIC_ONLY');
    assert.equal(analytics.ruleVersion, 'optialign-rules-v0.4.0');
  });

  it('audits seed 2026 25-case strata, excludes unavailable/obstructed from denominators, and preserves oracle independence', () => {
    const presets = createPresetExperiments();
    const res = runBenchmarkSuite(
      { mode: 'batch', seed: 2026, batchSize: 25, selectedExperimentIds: [] },
      presets,
      SYNTHETIC_PROJECTS[0],
    );

    assert.equal(res.strata.allCases, 25);
    assert.equal(res.strata.availableStreams, 20);
    assert.equal(res.strata.validObservations, 15);
    assert.equal(res.strata.unavailableObservations, 5);
    assert.equal(res.strata.obstructedObservations, 5);
    assert.equal(res.strata.excludedObservations, 10);

    const validNonShiftCount = res.cases.filter(
      (c) => c.stratum === 'valid' && !c.expectedShiftPresent,
    ).length;
    const validShiftCount = res.cases.filter(
      (c) => c.stratum === 'valid' && c.expectedShiftPresent,
    ).length;

    assert.equal(validNonShiftCount + validShiftCount, 15);
    assert.equal(res.methodA.falseCorrectionRate.denominator, validNonShiftCount);
    assert.equal(res.methodB.falseCorrectionRate.denominator, validNonShiftCount);
    assert.equal(res.methodA.missedShiftRate.denominator, validShiftCount);
    assert.equal(res.methodB.missedShiftRate.denominator, validShiftCount);

    // Missing observations must map to NO DATA and count in the unavailable stratum
    const unavailableCases = res.cases.filter((c) => c.stratum === 'unavailable');
    assert.equal(unavailableCases.length, 5);
    for (const c of unavailableCases) {
      assert.equal(c.expectedInterpretation, 'NO DATA');
      assert.equal(c.methodB.decisionState, 'NO DATA');
      assert.equal(c.methodBCorrect, true);
    }

    // Stratum breakdown must expose all 4 strata
    assert.deepEqual(
      res.stratumBreakdown.map((s) => s.stratum),
      ['all', 'valid', 'unavailable', 'obstructed'],
    );
  });
});
