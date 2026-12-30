import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPresetExperiments,
  normalizeProfile,
  SYNTHETIC_PROJECTS,
} from '../src/data/syntheticExperiments.ts';
import type { ExperimentRecord, TelemetryFrame } from '../src/types/optialign.ts';
import { BENCHMARK_RULE_VERSION, runBenchmarkSuite } from '../src/utils/benchmarkEngine.ts';
import { computeObservableRxDeficitDb } from '../src/utils/decisionEngineV2.ts';
import { buildExperimentCsv } from '../src/utils/exportCsv.ts';
import {
  buildReportCsv,
  computeLocalAnalytics,
  generateLocalReportSnapshot,
} from '../src/utils/reportEngine.ts';
import {
  buildAlgorithmRecommendation,
  buildDecisionHistoryWithAlgorithm,
  computeSimulationCoverageMetrics,
  DEFAULT_SIMULATION_ALGORITHM_MODE,
  DEFAULT_SIMULATION_RULE_VERSION,
  evaluateHistoricalOrSelectedAlgorithm,
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  hasDisplayableTrims,
  isLegacyRuleVersion,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
  resolveSimulationAlgorithmMode,
  resolveSimulationRuleVersion,
  SIMULATION_ALGORITHM_OPTIONS,
} from '../src/utils/simulationEngineSelector.ts';
import {
  OFFLINE_DRAFTS_STORAGE_KEY,
  scrubLegacyProtectedStorage,
} from '../src/utils/storageIsolation.ts';

describe('OptiAlign Phase 13 & 13A Algorithm Integration, Legacy Preservation & Reports', () => {
  const project = SYNTHETIC_PROJECTS[0];

  const baseFrame: TelemetryFrame = {
    tSec: 6.4,
    pitchErrUrad: 52.0,
    yawErrUrad: -28.0,
    totalAngularErrUrad: 59.06,
    fsmPitchCmdUrad: 0,
    fsmYawCmdUrad: 0,
    qpdOffsetXUm: -9.8,
    qpdOffsetYUm: 18.2,
    rxPowerDbm: -21.2,
    scintillationIndex: 0.09,
    trackingState: 'TRANSIENT',
    dataValid: true,
    relativeBrightnessPct: 63.0,
    markerObservationUrad: 52.0,
    expectedBrightnessPct: 0,
    expectedMarkerUrad: 0,
    obstructionActive: false,
    observationAvailable: true,
  };

  it('defaults active selector to V2.2-65 while preserving historical legacy V1 attribution', () => {
    assert.equal(DEFAULT_SIMULATION_ALGORITHM_MODE, 'v2.2-65');
    assert.equal(DEFAULT_SIMULATION_RULE_VERSION, 'optialign-rules-v2.2.0-exp');
    assert.equal(SIMULATION_ALGORITHM_OPTIONS.length, 2);

    // Active selector defaults to Safety-First V2.2-65; Balanced resolves to V2.2-62
    assert.equal(resolveSimulationAlgorithmMode(undefined), 'v2.2-65');
    assert.equal(resolveSimulationAlgorithmMode('optialign-rules-v2.2-62-exp'), 'v2.2-62');
    assert.equal(resolveSimulationRuleVersion('v2.2-62'), 'optialign-rules-v2.2-62-exp');

    // Historical resolution NEVER silently relabels legacy/unversioned records as V2.2
    assert.equal(resolveHistoricalAlgorithmVersion(undefined), LEGACY_V1_RULE_VERSION);
    assert.equal(resolveHistoricalAlgorithmVersion(null), LEGACY_V1_RULE_VERSION);
    assert.equal(resolveHistoricalAlgorithmVersion('optialign-rules-v0.4.0'), LEGACY_V1_RULE_VERSION);
    assert.equal(isLegacyRuleVersion(undefined), true);
    assert.equal(isLegacyRuleVersion('optialign-rules-v2.2.0-exp'), false);

    // normalizeProfile does not stamp V2.2 onto unversioned legacy profiles
    const normLegacy = normalizeProfile({ scenario: 'marker-displacement' });
    assert.equal(normLegacy.algorithmVersion, undefined);

    const normBalanced = normalizeProfile({
      scenario: 'marker-displacement',
      algorithmVersion: 'optialign-rules-v2.2-62-exp',
    });
    assert.equal(normBalanced.algorithmVersion, 'optialign-rules-v2.2-62-exp');
  });

  it('matches exact Rx-deficit rounding boundary (59.9 urad pitch, 0 yaw, 100% bright, 0.05 scint, -25.25 dBm)', () => {
    const boundaryFrame: TelemetryFrame = {
      ...baseFrame,
      pitchErrUrad: 59.9,
      yawErrUrad: 0,
      totalAngularErrUrad: 59.9,
      relativeBrightnessPct: 100.0,
      markerObservationUrad: 59.9,
      scintillationIndex: 0.05,
      rxPowerDbm: -25.25,
    };

    const deficit = computeObservableRxDeficitDb(100.0, 59.9, 0.05, -25.25);
    assert.equal(deficit, 6.0);

    for (const mode of ['v2.2-65', 'v2.2-62'] as const) {
      const ev = evaluateWithSimulationAlgorithm(boundaryFrame, project, mode);
      assert.equal(ev.decisionState, 'INSPECT');
      assert.equal(ev.evidenceState, 'Conflicting observations');
      assert.equal(ev.pitchTrimUrad, null);
      assert.equal(ev.yawTrimUrad, null);
      assert.equal(ev.proposedResidualUrad, null);
    }
  });

  it('distinguishes V2.2-65 and V2.2-62, refreshes decision history without frame mutation, and enforces null non-action trims', () => {
    const safeEval = evaluateWithSimulationAlgorithm(baseFrame, project, 'v2.2-65');
    const balEval = evaluateWithSimulationAlgorithm(baseFrame, project, 'v2.2-62');

    assert.equal(safeEval.decisionState, 'VERIFY');
    assert.equal(safeEval.pitchTrimUrad, null);
    assert.equal(safeEval.yawTrimUrad, null);
    assert.equal(safeEval.proposedResidualUrad, null);
    assert.equal(hasDisplayableTrims(safeEval), false);
    assert.match(formatSafeTrimsLabel(safeEval), /SUPPRESSED/);

    assert.equal(balEval.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(balEval.pitchTrimUrad, -52);
    assert.equal(balEval.yawTrimUrad, 28);
    assert.equal(hasDisplayableTrims(balEval), true);

    const inspectFrame: TelemetryFrame = {
      ...baseFrame,
      obstructionActive: true,
      relativeBrightnessPct: 0,
      markerObservationUrad: null,
    };
    const noDataFrame: TelemetryFrame = {
      ...baseFrame,
      observationAvailable: false,
      relativeBrightnessPct: null,
      markerObservationUrad: null,
    };

    const sequence = [baseFrame, inspectFrame, noDataFrame];
    const snapshotBefore = JSON.stringify(sequence);
    const histSafe = buildDecisionHistoryWithAlgorithm(sequence, project, 'v2.2-65');
    const histBal = buildDecisionHistoryWithAlgorithm(sequence, project, 'v2.2-62');
    assert.equal(JSON.stringify(sequence), snapshotBefore);
    assert.equal(histSafe[0].decisionState, 'VERIFY');
    assert.equal(histSafe[0].pitchTrimUrad, null);
    assert.equal(histBal[0].decisionState, 'CORRECTION SUGGESTED');
    assert.equal(histBal[0].pitchTrimUrad, -52);

    for (const nonActionFrame of [baseFrame, inspectFrame, noDataFrame]) {
      const rec = buildAlgorithmRecommendation(
        nonActionFrame,
        normalizeProfile({}),
        project,
        'v2.2-65',
      );
      assert.equal(rec.pitchTrimUrad, null);
      assert.equal(rec.yawTrimUrad, null);
    }
  });

  it('separates historical V1 results from V2.2 re-evaluation and labels mixed reports with separate benchmark attribution', () => {
    const presets = createPresetExperiments();

    const legacyV1Exp: ExperimentRecord = {
      ...presets[1],
      id: 'EXP-HIST-V1',
      isPreset: false,
      algorithmVersion: 'optialign-rules-v0.4.0',
      isLegacyAlgorithm: true,
      profile: {
        ...presets[1].profile,
        algorithmVersion: 'optialign-rules-v0.4.0',
      },
    };
    const safeExp: ExperimentRecord = {
      ...presets[0],
      id: 'EXP-SAFE-65',
      isPreset: false,
      algorithmVersion: 'optialign-rules-v2.2.0-exp',
      profile: { ...presets[0].profile, algorithmVersion: 'optialign-rules-v2.2.0-exp' },
    };
    const balancedExp: ExperimentRecord = {
      ...presets[2],
      id: 'EXP-BAL-62',
      isPreset: false,
      algorithmVersion: 'optialign-rules-v2.2-62-exp',
      profile: { ...presets[2].profile, algorithmVersion: 'optialign-rules-v2.2-62-exp' },
    };

    // Historical evaluation keeps V1 rule while explicit override records separate re-evaluation
    const v1HistEval = evaluateHistoricalOrSelectedAlgorithm(baseFrame, project, 'optialign-rules-v0.4.0');
    const v22Reeval = evaluateWithSimulationAlgorithm(baseFrame, project, 'v2.2-65');
    assert.equal(v1HistEval.decisionState, 'CORRECTION SUGGESTED');
    assert.equal(v22Reeval.decisionState, 'VERIFY');

    const legacyCsv = buildExperimentCsv(legacyV1Exp);
    assert.match(legacyCsv, /# Historical Attribution: optialign-rules-v0\.4\.0/);
    assert.match(legacyCsv, /# Rule Version: optialign-rules-v0\.4\.0/);

    const reevalCsv = buildExperimentCsv(legacyV1Exp, 'v2.2-65');
    assert.match(reevalCsv, /# Historical Attribution: optialign-rules-v0\.4\.0/);
    assert.match(reevalCsv, /# Rule Version: optialign-rules-v2\.2\.0-exp/);
    assert.match(reevalCsv, /# Scope Note: Re-evaluated under optialign-rules-v2\.2\.0-exp/);

    const coverage = computeSimulationCoverageMetrics(
      balancedExp.frames,
      project,
      balancedExp.algorithmVersion,
    );
    assert.equal(coverage.decisiveCount + coverage.abstainCount, coverage.totalFrames);

    // Mixed-algorithm report with separate linked legacy benchmark
    const bm = runBenchmarkSuite(
      { mode: 'single', seed: 2026, batchSize: 1, selectedExperimentIds: [presets[0].id] },
      presets,
      project,
      '2026-12-27T12:00:00Z',
    );
    const savedBm = {
      id: bm.runId,
      executedAtIso: bm.executedAtIso,
      mode: bm.config.mode,
      seed: bm.config.seed,
      batchSize: bm.config.batchSize,
      ruleVersion: bm.ruleVersion,
      datasetDescription: bm.datasetDescription,
      totalExperiments: bm.totalExperiments,
      config: bm.config as unknown as Record<string, unknown>,
      summary: { methodA: bm.methodA, methodB: bm.methodB },
      scenarioBreakdown: [],
      failureCases: [],
    };

    const mixedAnalytics = computeLocalAnalytics([legacyV1Exp, safeExp, balancedExp], [savedBm]);
    assert.match(mixedAnalytics.ruleVersion ?? '', /^MIXED \(/);

    const mixedRpt = generateLocalReportSnapshot(
      {
        title: 'Mixed Algorithm Report',
        reportType: 'comparative',
        experimentIds: [legacyV1Exp.id, safeExp.id, balancedExp.id],
        benchmarkRunId: savedBm.id,
        selectedSections: ['executive-summary', 'configuration', 'decisions', 'comparison', 'traceability'],
        reviewerNotes: 'Verify mixed per-experiment + benchmark attribution.',
        save: false,
      },
      [legacyV1Exp, safeExp, balancedExp],
      [savedBm],
    );

    assert.equal(
      mixedRpt.experimentRuleSummary,
      'MIXED (optialign-rules-v0.4.0 + optialign-rules-v2.2.0-exp + optialign-rules-v2.2-62-exp)',
    );
    assert.equal(mixedRpt.benchmarkRuleVersion, BENCHMARK_RULE_VERSION);
    assert.deepEqual(mixedRpt.experimentRuleVersions, {
      'EXP-HIST-V1': 'optialign-rules-v0.4.0',
      'EXP-SAFE-65': 'optialign-rules-v2.2.0-exp',
      'EXP-BAL-62': 'optialign-rules-v2.2-62-exp',
    });

    const mixedCsv = buildReportCsv(mixedRpt);
    assert.match(mixedCsv, /# Experiment Rule Versions: MIXED/);
    assert.match(mixedCsv, /# Linked Benchmark Rule Version: optialign-rules-v0\.4\.0/);
  });

  it('preserves legacy localStorage draft attribution without silently relabeling as V2.2', () => {
    const presets = createPresetExperiments();
    const legacyDraft = {
      ...presets[0],
      id: 'EXP-LEGACY-DRAFT-1',
      isPreset: false,
      sourceLabel: 'SYNTHETIC LOCAL · SAVED',
    };
    delete (legacyDraft as { algorithmVersion?: string }).algorithmVersion;
    delete (legacyDraft.profile as { algorithmVersion?: string }).algorithmVersion;

    const store = new Map<string, string>([
      [OFFLINE_DRAFTS_STORAGE_KEY, JSON.stringify([legacyDraft])],
    ]);
    const scrub = scrubLegacyProtectedStorage(
      {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => {
          store.set(k, v);
        },
        removeItem: (k) => {
          store.delete(k);
        },
      },
      presets,
      (raw) => {
        const hist = resolveHistoricalAlgorithmVersion(
          raw.algorithmVersion ?? raw.profile?.algorithmVersion,
          raw.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
        );
        const prof = normalizeProfile({ ...(raw.profile ?? {}), algorithmVersion: hist });
        return {
          ...raw,
          algorithmVersion: hist,
          isLegacyAlgorithm: isLegacyRuleVersion(hist),
          profile: prof,
        };
      },
    );

    assert.equal(scrub.drafts.length, 1);
    assert.equal(scrub.drafts[0].algorithmVersion, 'optialign-rules-v0.4.0');
    assert.equal(scrub.drafts[0].isLegacyAlgorithm, true);
  });
});
