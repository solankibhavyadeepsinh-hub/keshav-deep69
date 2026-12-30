import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPresetExperiments,
  SYNTHETIC_PROJECTS,
} from '../src/data/syntheticExperiments.ts';
import {
  BENCHMARK_RULE_VERSION,
  canonicalFrameSignature,
  evaluateBrightnessBaseline,
  exportBenchmarkCsv,
  exportBenchmarkJson,
  formatBenchmarkExportSlug,
  formatRate,
  runBenchmarkSuite,
} from '../src/utils/benchmarkEngine.ts';
import { renderClientBenchmarkPdf } from '../src/utils/benchmarkPdfGenerator.ts';
import { evaluateDecision } from '../src/utils/decisionEngine.ts';

describe('OptiAlign Phase 4 Comparative Analysis & Benchmarking', () => {
  const project = SYNTHETIC_PROJECTS[0];
  const presets = createPresetExperiments();

  it('calculates exact numerator/denominator metrics and handles zero denominators with N/A', () => {
    const zeroRate = formatRate(0, 0);
    assert.equal(zeroRate.percent, null);
    assert.match(zeroRate.display, /^N\/A \(0\/0\)/);

    // Run single experiment on Stable observation only (0 shift cases -> missedShiftRate denominator is 0 -> N/A)
    const stablePreset = presets.find((p) => p.profile.scenario === 'stable-observation')!;
    const stableOnly = runBenchmarkSuite(
      {
        mode: 'single',
        seed: 100,
        batchSize: 4,
        selectedExperimentIds: [stablePreset.id],
      },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );
    assert.equal(stableOnly.methodA.missedShiftRate.denominator, 0);
    assert.equal(stableOnly.methodA.missedShiftRate.percent, null);
    assert.match(stableOnly.methodA.missedShiftRate.display, /^N\/A/);

    // Full batch has both shift and non-shift cases
    const batch = runBenchmarkSuite(
      {
        mode: 'batch',
        seed: 2026,
        batchSize: 15,
        selectedExperimentIds: [],
      },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );
    assert.equal(batch.totalExperiments, 15);
    assert.ok(batch.methodA.falseCorrectionRate.denominator > 0);
    assert.ok(batch.methodA.missedShiftRate.denominator > 0);
    assert.equal(
      batch.methodB.exactMatchRate.numerator,
      batch.cases.filter((c) => c.methodBCorrect).length,
    );
  });

  it('feeds identical synthetic inputs to Method A and Method B with hidden label isolation', () => {
    const batch = runBenchmarkSuite(
      {
        mode: 'randomized-blind',
        seed: 4242,
        batchSize: 10,
        selectedExperimentIds: [],
      },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );

    for (const c of batch.cases) {
      assert.equal('scenario' in c.frame, false);
      const directA = evaluateBrightnessBaseline({ ...c.frame });
      const directB = evaluateDecision({ ...c.frame }, project);
      assert.deepEqual(c.methodA, directA);
      assert.deepEqual(c.methodB, directB);
      assert.equal(c.methodA.timestampSec, c.methodB.timestampSec);
    }
  });

  it('guarantees reproducible outputs for identical random seeds and distinct sequences for different seeds', () => {
    const run1 = runBenchmarkSuite(
      { mode: 'randomized-blind', seed: 7777, batchSize: 12, selectedExperimentIds: [] },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );
    const run2 = runBenchmarkSuite(
      { mode: 'randomized-blind', seed: 7777, batchSize: 12, selectedExperimentIds: [] },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );
    const runDifferent = runBenchmarkSuite(
      { mode: 'randomized-blind', seed: 8888, batchSize: 12, selectedExperimentIds: [] },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );

    assert.deepEqual(run1, run2);
    assert.notDeepEqual(
      run1.cases.map((c) => c.scenario),
      runDifferent.cases.map((c) => c.scenario),
    );
  });

  it('surfaces all failed or uncertain cases transparently in failureCases', () => {
    const batch = runBenchmarkSuite(
      { mode: 'batch', seed: 2026, batchSize: 15, selectedExperimentIds: [] },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );
    const expectedFailures = batch.cases.filter(
      (c) =>
        !c.methodACorrect ||
        !c.methodBCorrect ||
        c.methodB.decisionState === 'INSPECT' ||
        c.methodB.decisionState === 'VERIFY' ||
        c.methodB.decisionState === 'NO DATA',
    );
    assert.equal(batch.failureCases.length, expectedFailures.length);
    assert.ok(batch.failureCases.length > 0);
  });

  it('exports CSV and JSON matching displayed metrics, seed, rule version, and case rows', () => {
    const batch = runBenchmarkSuite(
      { mode: 'batch', seed: 2026, batchSize: 10, selectedExperimentIds: [] },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );

    const csv = exportBenchmarkCsv(batch);
    assert.match(csv, /Random Seed: 2026/);
    assert.match(csv, new RegExp(`Rule Version: ${BENCHMARK_RULE_VERSION}`));
    assert.match(csv, /2026-12-27T12:00:00Z/);
    assert.ok(csv.includes(batch.cases[0].caseId));
    assert.ok(csv.includes(batch.methodA.falseCorrectionRate.display));

    const parsedJson = JSON.parse(exportBenchmarkJson(batch));
    assert.equal(parsedJson.config.seed, 2026);
    assert.equal(parsedJson.ruleVersion, BENCHMARK_RULE_VERSION);
    assert.equal(parsedJson.summary.totalExperiments, batch.totalExperiments);
    assert.equal(parsedJson.cases.length, batch.cases.length);
  });

  it('detects canonical cross-seed duplicates across seeds 2026-2030 (125 cases, 121 unique, 4 repeated) independent of case IDs', () => {
    const multi = runBenchmarkSuite(
      {
        mode: 'multi-seed',
        seed: 2026,
        seeds: [2026, 2027, 2028, 2029, 2030],
        batchSize: 25,
        selectedExperimentIds: [],
      },
      presets,
      project,
      '2026-12-28T15:00:00Z',
    );

    assert.equal(multi.seedCount, 5);
    assert.deepEqual(multi.seedsExecuted, [2026, 2027, 2028, 2029, 2030]);
    assert.equal(multi.deduplication.totalExecutedCases, 125);
    assert.equal(multi.deduplication.uniqueObservationFrames, 121);
    assert.equal(multi.deduplication.repeatedObservations, 4);

    // Canonical signature matches across repeated cases even though caseIds and seeds differ
    const firstPair = multi.deduplication.repeatedPairs[0];
    const dupCase = multi.cases.find((c) => c.caseId === firstPair.duplicateCaseId)!;
    const origCase = multi.cases.find((c) => c.caseId === firstPair.firstCaseId)!;
    assert.notEqual(dupCase.caseId, origCase.caseId);
    assert.equal(canonicalFrameSignature(dupCase.frame), canonicalFrameSignature(origCase.frame));
    assert.equal(dupCase.canonicalFrameHash, origCase.canonicalFrameHash);

    // Dual reporting views preserve valid-only denominator integrity
    assert.equal(multi.allExecutedView.sampleSize, 125);
    assert.equal(multi.uniqueOnlyView.sampleSize, 121);
    assert.equal(
      multi.uniqueOnlyView.validCount + multi.uniqueOnlyView.excludedCount,
      121,
    );
    const uniqueValidNoShift = multi.cases.filter(
      (c) => !c.isDuplicateObservation && c.stratum === 'valid' && !c.expectedShiftPresent,
    ).length;
    const uniqueValidShift = multi.cases.filter(
      (c) => !c.isDuplicateObservation && c.stratum === 'valid' && c.expectedShiftPresent,
    ).length;
    assert.equal(multi.uniqueOnlyView.methodA.falseCorrectionRate.denominator, uniqueValidNoShift);
    assert.equal(multi.uniqueOnlyView.methodB.falseCorrectionRate.denominator, uniqueValidNoShift);
    assert.equal(multi.uniqueOnlyView.methodA.missedShiftRate.denominator, uniqueValidShift);
    assert.equal(multi.uniqueOnlyView.methodB.missedShiftRate.denominator, uniqueValidShift);

    // Label-independence audit discloses both isolation and shared-threshold caveat honestly
    assert.equal(multi.labelIndependenceAudit.outputsIsolatedFromOracle, true);
    assert.equal(multi.labelIndependenceAudit.oracleSharesThresholdsWithMethodB, true);
    assert.match(multi.labelIndependenceAudit.physicalValidationStatus, /NOT PHYSICALLY VALIDATED/);

    // CSV & JSON exports include duplicate stats, unique-only view, and limitations
    const csv = exportBenchmarkCsv(multi);
    assert.match(csv, /Unique Observation Frames \(Unique-Only View\): 121/);
    assert.match(csv, /Repeated Observations Across\/Within Seeds: 4/);
    assert.match(csv, /Physical Validation Status: NOT PHYSICALLY VALIDATED/);

    const parsed = JSON.parse(exportBenchmarkJson(multi));
    assert.equal(parsed.seedCount, 5);
    assert.equal(parsed.deduplication.uniqueObservationFrames, 121);
    assert.equal(parsed.uniqueOnlyView.sampleSize, 121);
    assert.ok(Array.isArray(parsed.evaluationLimitations) && parsed.evaluationLimitations.length >= 3);
    assert.equal(formatBenchmarkExportSlug(multi), 'seeds-2026-2030');
    assert.match(csv, /Observation Availability Rate \(Available Streams\):/);
    assert.ok(parsed.observationAvailabilityRate);
  });

  it('keeps INSPECT and VERIFY explanations dynamically consistent with evaluated conditions', () => {
    const multi = runBenchmarkSuite(
      {
        mode: 'multi-seed',
        seed: 2026,
        seeds: [2026, 2027, 2028, 2029, 2030],
        batchSize: 25,
        selectedExperimentIds: [],
      },
      presets,
      project,
      '2026-12-29T07:00:00Z',
    );

    const auditedIds = [
      'S2027-BM-022',
      'S2028-BM-007',
      'S2028-BM-012',
      'S2030-BM-002',
      'S2030-BM-022',
    ];
    for (const id of auditedIds) {
      const c = multi.cases.find((x) => x.caseId === id);
      assert.ok(c, `Missing case ${id}`);
      assert.equal(c.methodB.decisionState, 'INSPECT');
      assert.match(c.methodB.reason, /below the 15\.0% detector capture floor/i);
      assert.match(c.methodB.reason, /dataValid remained within bounds/i);
      assert.doesNotMatch(c.methodB.reason, /Rx power .* fall below/i);
      assert.match(c.disagreementReason, /issued INSPECT/);
      assert.doesNotMatch(c.disagreementReason, /requested margin verification/i);
    }

    // Distinctness between VERIFY and INSPECT, plus dataValid=false branch accuracy
    const verifyCase = multi.cases.find((c) => c.methodB.decisionState === 'VERIFY');
    assert.ok(verifyCase);
    assert.match(verifyCase.disagreementReason, /issued VERIFY/);
    assert.doesNotMatch(verifyCase.disagreementReason, /issued INSPECT/);

    const syntheticDataInvalid = {
      ...multi.cases[0].frame,
      observationAvailable: true,
      obstructionActive: false,
      relativeBrightnessPct: 45,
      markerObservationUrad: 10,
      rxPowerDbm: -39.2,
      dataValid: false,
    };
    const evalInvalid = evaluateDecision(syntheticDataInvalid, project);
    assert.equal(evalInvalid.decisionState, 'INSPECT');
    assert.match(evalInvalid.reason, /dataValid=false/);
    assert.match(evalInvalid.reason, />= 15\.0% floor/);
  });

  it('generates complete multi-seed A4 PDF with exact 2026-2030 fixture metrics, dynamic alternate configs, zero broken chars, and paginated non-duplicated appendix', () => {
    const multi = runBenchmarkSuite(
      {
        mode: 'multi-seed',
        seed: 2026,
        seeds: [2026, 2027, 2028, 2029, 2030],
        batchSize: 25,
        selectedExperimentIds: [],
      },
      presets,
      project,
      '2026-12-29T07:42:47.198Z',
    );

    assert.equal(multi.sampleSize, 125);
    assert.equal(multi.deduplication.uniqueObservationFrames, 121);
    assert.equal(multi.deduplication.repeatedObservations, 4);
    assert.equal(multi.validObservationsCount, 75);
    assert.equal(multi.excludedObservationsCount, 50);
    assert.equal(multi.failureCases.length, 100);
    assert.equal(multi.allExecutedView.methodA.exactMatchRate.display, '40.0% (50/125)');
    assert.equal(multi.allExecutedView.methodB.exactMatchRate.display, '100.0% (125/125)');
    assert.equal(multi.uniqueOnlyView.methodA.exactMatchRate.display, '40.5% (49/121)');
    assert.equal(multi.uniqueOnlyView.methodB.exactMatchRate.display, '100.0% (121/121)');

    const pdfBytes = renderClientBenchmarkPdf(multi);
    const pdfText = new TextDecoder('latin1').decode(pdfBytes);
    assert.ok(pdfText.startsWith('%PDF-1.4'));
    assert.ok(pdfText.trim().endsWith('%%EOF'));
    assert.doesNotMatch(pdfText, /\((?:[^)\\]|\\.)*\?(?:[^)\\]|\\.)*\) Tj/);
    assert.ok(pdfText.includes(multi.runId));
    assert.ok(pdfText.includes('50/125'));
    assert.ok(pdfText.includes('125/125'));
    assert.ok(pdfText.includes('49/121'));
    assert.ok(pdfText.includes('121/121'));
    assert.ok(pdfText.includes('100 CASES'));

    // Every flagged case appears in the appendix (100/100) and none is dropped
    for (const fc of multi.failureCases) {
      assert.ok(pdfText.includes(fc.caseId), `Missing ${fc.caseId} from PDF`);
    }

    // Dynamic alternate configuration (different seeds & batch size)
    const alt = runBenchmarkSuite(
      {
        mode: 'multi-seed',
        seed: 3001,
        seeds: [3001, 3002],
        batchSize: 10,
        selectedExperimentIds: [],
      },
      presets,
      project,
      '2026-12-29T08:00:00Z',
    );
    const altPdf = new TextDecoder('latin1').decode(renderClientBenchmarkPdf(alt));
    assert.equal(alt.sampleSize, 20);
    assert.equal(alt.seedCount, 2);
    assert.ok(altPdf.includes('3001, 3002'));
    assert.ok(altPdf.includes(alt.runId));
    assert.doesNotMatch(altPdf, /2026, 2027, 2028/);
  });
});
