import type {
  ReportGenerateRequest,
  ReportSnapshot,
  ResearchAnalytics,
  SavedBenchmarkRecord,
  TraceabilityItem,
} from '../api/optialignApi.ts';
import { APP_VERSION, SYNTHETIC_PROJECTS } from '../data/syntheticExperiments.ts';
import type { ExperimentRecord } from '../types/optialign.ts';
import { BENCHMARK_RULE_VERSION, formatRate } from './benchmarkEngine.ts';
import {
  buildDecisionHistoryForRule,
  evaluateHistoricalOrSelectedAlgorithm,
  isLegacyRuleVersion,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
  summarizeExperimentRuleVersions,
} from './simulationEngineSelector.ts';

/**
 * Local deterministic fallback generator for Research Analytics & Report Snapshots
 * when the backend is offline, matching backend calculations strictly from stored records.
 */
export function computeLocalAnalytics(
  experiments: ExperimentRecord[],
  benchmarks: SavedBenchmarkRecord[],
): ResearchAnalytics {
  const nowIso = new Date().toISOString();
  const presetCount = experiments.filter((e) => e.isPreset).length;
  const savedCount = experiments.length - presetCount;

  const scenCounts: Record<string, number> = {};
  let unresolvedNum = 0;
  let totalSampled = 0;
  let availableStreams = 0;
  let validObs = 0;
  let unavailableObs = 0;
  let obstructedObs = 0;
  let excludedObs = 0;
  let incorrectRecommendations = 0;
  let correctUncertaintyResponses = 0;
  let falseRecNum = 0;
  let falseRecDen = 0;
  let missedNum = 0;
  let missedDen = 0;

  const trends: ResearchAnalytics['experimentTrends'] = [];

  for (const exp of [...experiments].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const scen = exp.profile.scenario;
    scenCounts[scen] = (scenCounts[scen] ?? 0) + 1;
    const proj = SYNTHETIC_PROJECTS.find((p) => p.id === exp.projectId) ?? SYNTHETIC_PROJECTS[0];

    const step = Math.max(1, Math.floor(exp.frames.length / 10));
    for (let i = 0; i < exp.frames.length; i += step) {
      const f = exp.frames[i];
      totalSampled += 1;
      const isUnavailable = !f.observationAvailable;
      const isObstructed = f.observationAvailable && f.obstructionActive;
      const isValidObs =
        f.observationAvailable && !f.obstructionActive && f.markerObservationUrad !== null;

      if (f.observationAvailable) availableStreams += 1;
      if (isUnavailable) unavailableObs += 1;
      else if (isObstructed) obstructedObs += 1;
      else if (isValidObs) validObs += 1;

      if (!isValidObs) {
        excludedObs += 1;
      }
      const expRule = resolveHistoricalAlgorithmVersion(
        exp.algorithmVersion ?? exp.profile.algorithmVersion,
        LEGACY_V1_RULE_VERSION,
      );
      const evalRes = evaluateHistoricalOrSelectedAlgorithm(f, proj, expRule);
      if (evalRes.decisionState === 'INSPECT' || evalRes.decisionState === 'VERIFY' || evalRes.decisionState === 'NO DATA') {
        unresolvedNum += 1;
      }
      if (!isValidObs) {
        if (
          (isUnavailable && evalRes.decisionState === 'NO DATA') ||
          (isObstructed && (evalRes.decisionState === 'INSPECT' || evalRes.decisionState === 'VERIFY'))
        ) {
          correctUncertaintyResponses += 1;
        }
        continue;
      }

      const shiftPresent =
        f.dataValid &&
        (f.relativeBrightnessPct ?? 0) >= 15 &&
        f.totalAngularErrUrad >= 35;

      if (!shiftPresent) {
        falseRecDen += 1;
        if (evalRes.decisionState === 'CORRECTION SUGGESTED') {
          falseRecNum += 1;
          incorrectRecommendations += 1;
        } else if (evalRes.decisionState === 'INSPECT' || evalRes.decisionState === 'VERIFY') {
          correctUncertaintyResponses += 1;
        }
      } else {
        missedDen += 1;
        if (evalRes.decisionState !== 'CORRECTION SUGGESTED' && evalRes.decisionState !== 'VERIFY') {
          missedNum += 1;
          incorrectRecommendations += 1;
        } else if (evalRes.decisionState === 'VERIFY') {
          correctUncertaintyResponses += 1;
        }
      }
    }

    const validB = exp.frames
      .map((f) => f.relativeBrightnessPct)
      .filter((v): v is number => v !== null);
    const avgB =
      validB.length > 0
        ? Math.round((validB.reduce((a, b) => a + b, 0) / validB.length) * 10) / 10
        : null;
    const peakErr = Math.max(0, ...exp.frames.map((f) => f.totalAngularErrUrad));

    trends.push({
      experimentId: exp.id,
      name: exp.name,
      createdDate: exp.createdAt.slice(0, 10),
      scenario: scen,
      peakOffsetUrad: Math.round(peakErr * 10) / 10,
      avgBrightnessPct: avgB,
      frameCount: exp.frames.length,
    });
  }

  return {
    generatedAtIso: nowIso,
    experimentCount: experiments.length,
    presetCount,
    savedCount,
    benchmarkCount: benchmarks.length,
    sampleSize: totalSampled,
    availableStreams,
    validObservations: validObs,
    unavailableObservations: unavailableObs,
    obstructedObservations: obstructedObs,
    excludedObservations: excludedObs,
    incorrectRecommendations,
    correctUncertaintyResponses,
    evaluationUnit: 'Valid unobstructed sampled frames (excludes unavailable & obstructed)',
    ruleVersion: (() => {
      const explicitNonPresetRules = experiments
        .filter((e) => !e.isPreset)
        .map((e) =>
          resolveHistoricalAlgorithmVersion(
            e.algorithmVersion ?? e.profile.algorithmVersion,
            LEGACY_V1_RULE_VERSION,
          ),
        );
      return explicitNonPresetRules.length > 0
        ? summarizeExperimentRuleVersions(explicitNonPresetRules)
        : BENCHMARK_RULE_VERSION;
    })(),
    datasetSource: 'SYNTHETIC_ONLY',
    scenarioDistribution: Object.entries(scenCounts).map(([k, v]) => ({
      scenario: k,
      label: k.replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
      count: v,
    })),
    unresolvedCases: formatRate(unresolvedNum, totalSampled),
    falseRecommendationRate: formatRate(falseRecNum, falseRecDen),
    missedSimulatedShiftRate: formatRate(missedNum, missedDen),
    comparisonSummaries: benchmarks.map((b) => {
      const ma = (b.summary.methodA ?? {}) as Record<string, { display?: string }>;
      const mb = (b.summary.methodB ?? {}) as Record<string, { display?: string }>;
      return {
        id: b.id,
        executedAtIso: b.executedAtIso,
        mode: b.mode,
        seed: b.seed,
        totalExperiments: b.totalExperiments,
        failureCount: b.failureCases.length,
        methodAFalseCorrection: ma.falseCorrectionRate?.display ?? 'N/A',
        methodBFalseCorrection: mb.falseCorrectionRate?.display ?? 'N/A',
        methodAMissedShift: ma.missedShiftRate?.display ?? 'N/A',
        methodBMissedShift: mb.missedShiftRate?.display ?? 'N/A',
      };
    }),
    experimentTrends: trends,
  };
}

export function generateLocalReportSnapshot(
  req: ReportGenerateRequest,
  experiments: ExperimentRecord[],
  benchmarks: SavedBenchmarkRecord[],
): ReportSnapshot {
  const now = new Date().toISOString();
  const selectedExps =
    req.experimentIds.length > 0
      ? experiments.filter((e) => req.experimentIds.includes(e.id))
      : req.reportType === 'single'
        ? experiments.slice(0, 1)
        : experiments;

  const selectedBm = req.benchmarkRunId
    ? benchmarks.find((b) => b.id === req.benchmarkRunId) ?? null
    : req.reportType !== 'single' && benchmarks.length > 0
      ? benchmarks[0]
      : null;

  const analytics = computeLocalAnalytics(selectedExps, selectedBm ? [selectedBm] : []);
  const traceability: TraceabilityItem[] = [];
  const decisionSummary: ReportSnapshot['decisionSummary'] = [];

  const expRuleVersions: Record<string, string> = {};

  const experimentSnapshots = selectedExps.map((exp) => {
    const validB = exp.frames
      .map((f) => f.relativeBrightnessPct)
      .filter((v): v is number => v !== null);
    const minB = validB.length > 0 ? `${Math.min(...validB).toFixed(1)}%` : 'N/A';
    const unavail = exp.frames.filter((f) => !f.observationAvailable).length;
    const peakErr = Math.round(Math.max(0, ...exp.frames.map((f) => f.totalAngularErrUrad)) * 10) / 10;
    const proj = SYNTHETIC_PROJECTS.find((p) => p.id === exp.projectId) ?? SYNTHETIC_PROJECTS[0];
    const expRule = resolveHistoricalAlgorithmVersion(
      exp.algorithmVersion ?? exp.profile.algorithmVersion,
      LEGACY_V1_RULE_VERSION,
    );
    expRuleVersions[exp.id] = expRule;

    const decisionsToUse =
      exp.decisions && exp.decisions.length > 0 && exp.decisions.every((d) => d.ruleVersion === expRule)
        ? exp.decisions
        : buildDecisionHistoryForRule(exp.frames, proj, expRule);

    for (const d of decisionsToUse) {
      const isNonAction =
        d.decisionState === 'VERIFY' ||
        d.decisionState === 'INSPECT' ||
        d.decisionState === 'NO DATA';
      decisionSummary.push({
        experimentId: exp.id,
        tSec: d.tSec,
        decisionState: d.decisionState,
        evidenceState: d.evidenceState,
        recommendationTitle: d.recommendationTitle,
        reason: d.reason,
        ruleVersion: expRule,
        pitchTrimUrad: isNonAction ? null : (d.pitchTrimUrad ?? null),
        yawTrimUrad: isNonAction ? null : (d.yawTrimUrad ?? null),
        proposedResidualUrad: isNonAction ? null : (d.proposedResidualUrad ?? null),
      });
    }

    traceability.push({
      metricLabel: `Peak Offset (${exp.id})`,
      valueDisplay: `${peakErr.toFixed(1)} µrad`,
      sourceExperimentId: exp.id,
      datasetSource: exp.sourceLabel,
      ruleVersion: expRule,
      benchmarkSeed: selectedBm?.seed ?? null,
      calculationMethod: 'max(totalAngularErrUrad across stored synthetic frames)',
      numerator: exp.frames.length - unavail,
      denominator: exp.frames.length,
      executionTimestamp: exp.createdAt,
    });

    return {
      id: exp.id,
      name: exp.name,
      projectId: exp.projectId,
      scenario: exp.profile.scenario,
      durationSec: exp.profile.durationSec,
      relativeBrightnessPct: exp.profile.relativeBrightnessPct,
      markerPositionUrad: exp.profile.markerPositionUrad,
      sourceLabel: exp.sourceLabel,
      algorithmVersion: expRule,
      isLegacyAlgorithm: isLegacyRuleVersion(expRule),
      frameCount: exp.frames.length,
      unavailableFrames: unavail,
      peakAngularErrorUrad: peakErr,
      minBrightnessPct: minB,
      createdAt: exp.createdAt,
    };
  });

  const experimentRuleSummary = summarizeExperimentRuleVersions(Object.values(expRuleVersions));
  const benchmarkRuleVersion = selectedBm?.ruleVersion ?? null;

  if (selectedExps.length > 0) {
    traceability.push({
      metricLabel: 'False Recommendation Rate (Valid Only)',
      valueDisplay: analytics.falseRecommendationRate.display,
      sourceExperimentId: selectedExps.map((e) => e.id).join(', '),
      datasetSource: selectedExps[0].sourceLabel,
      ruleVersion: experimentRuleSummary,
      benchmarkSeed: selectedBm?.seed ?? null,
      calculationMethod:
        'CORRECTION SUGGESTED count on valid unobstructed non-shifted sampled frames (excludes unavailable & obstructed)',
      numerator: analytics.falseRecommendationRate.numerator,
      denominator: analytics.falseRecommendationRate.denominator,
      executionTimestamp: now,
    });
    traceability.push({
      metricLabel: 'Missed Simulated Shift Rate (Valid Only)',
      valueDisplay: analytics.missedSimulatedShiftRate.display,
      sourceExperimentId: selectedExps.map((e) => e.id).join(', '),
      datasetSource: selectedExps[0].sourceLabel,
      ruleVersion: experimentRuleSummary,
      benchmarkSeed: selectedBm?.seed ?? null,
      calculationMethod:
        'Non-correction/non-verify count on valid unobstructed shifted sampled frames (>= 35 urad)',
      numerator: analytics.missedSimulatedShiftRate.numerator,
      denominator: analytics.missedSimulatedShiftRate.denominator,
      executionTimestamp: now,
    });
  }

  return {
    id: `RPT-${Math.random().toString(16).slice(2, 10).toUpperCase()}`,
    title: req.title.trim(),
    reportType: req.reportType,
    createdAt: now,
    updatedAt: now,
    appVersion: APP_VERSION,
    ruleVersion: selectedExps.length > 0 ? experimentRuleSummary : (benchmarkRuleVersion ?? BENCHMARK_RULE_VERSION),
    experimentRuleVersions: expRuleVersions,
    experimentRuleSummary,
    benchmarkRuleVersion,
    syntheticLabel: 'SYNTHETIC SIMULATION — NOT FIELD VALIDATED',
    reviewerNotes: req.reviewerNotes,
    selectedSections: req.selectedSections,
    sourceExperimentIds: selectedExps.map((e) => e.id),
    benchmarkRunId: selectedBm?.id ?? null,
    executiveSummary:
      selectedExps.length === 0
        ? 'No stored experiments matched the report selection. Metrics remain N/A without fabricated values.'
        : `Generated ${req.reportType} engineering report covering ${selectedExps.length} stored synthetic experiment(s). Sampled ${analytics.sampleSize ?? 0} frames (${analytics.validObservations ?? 0} valid, ${analytics.unavailableObservations ?? 0} unavailable, ${analytics.obstructedObservations ?? 0} obstructed). Valid-only false recommendation rate: ${analytics.falseRecommendationRate.display}; missed simulated shift rate: ${analytics.missedSimulatedShiftRate.display}.`,
    experimentSnapshots,
    decisionSummary,
    comparisonSummary: selectedBm
      ? {
          benchmarkId: selectedBm.id,
          mode: selectedBm.mode,
          seed: selectedBm.seed,
          seedCount: (selectedBm.summary.seedCount as number | undefined) ?? 1,
          seedsExecuted: (selectedBm.summary.seedsExecuted as number[] | undefined) ?? [selectedBm.seed],
          ruleVersion: selectedBm.ruleVersion,
          totalExperiments: selectedBm.totalExperiments,
          deduplication: (selectedBm.summary.deduplication as NonNullable<ReportSnapshot['comparisonSummary']>['deduplication']) ?? null,
          allExecutedView: (selectedBm.summary.allExecutedView as NonNullable<ReportSnapshot['comparisonSummary']>['allExecutedView']) ?? null,
          uniqueOnlyView: (selectedBm.summary.uniqueOnlyView as NonNullable<ReportSnapshot['comparisonSummary']>['uniqueOnlyView']) ?? null,
          labelIndependenceAudit: (selectedBm.summary.labelIndependenceAudit as NonNullable<ReportSnapshot['comparisonSummary']>['labelIndependenceAudit']) ?? null,
          methodA: (selectedBm.summary.methodA ?? {}) as Record<string, { display?: string; percent?: number | null }>,
          methodB: (selectedBm.summary.methodB ?? {}) as Record<string, { display?: string; percent?: number | null }>,
        }
      : null,
    failureCases: (selectedBm?.failureCases ?? []) as ReportSnapshot['failureCases'],
    traceability,
    limitations: [
      'SYNTHETIC SIMULATION — NOT FIELD VALIDATED.',
      'Expected-label agreement evaluates synthetic rule consistency (deriveExpectedGroundTruth shares thresholds with Method B) rather than independent physical truth.',
      'Uncertainty responses (INSPECT / VERIFY / NO DATA) verify conservative deferral under degraded synthetic signals and are distinct from physical link recovery.',
      ...((selectedBm?.summary.deduplication as { repeatedObservations?: number; uniqueObservationFrames?: number; totalExecutedCases?: number } | undefined)
        ?.repeatedObservations
        ? [
            `Cross-seed duplicate audit: ${(selectedBm?.summary.deduplication as { repeatedObservations: number }).repeatedObservations} repeated canonical frame(s) across ${(selectedBm?.summary.seedCount as number | undefined) ?? 1} seed(s) (${(selectedBm?.summary.deduplication as { uniqueObservationFrames: number }).uniqueObservationFrames} unique / ${(selectedBm?.summary.deduplication as { totalExecutedCases: number }).totalExecutedCases} executed).`,
          ]
        : []),
      'No physical optical hardware or atmospheric field measurements are attached.',
    ],
  };
}

export function buildReportCsv(report: ReportSnapshot): string {
  const comp = report.comparisonSummary;
  const dedup = comp?.deduplication;
  const expRuleMapEntries = report.experimentRuleVersions
    ? Object.entries(report.experimentRuleVersions).map(([id, rv]) => `${id}=${rv}`).join(', ')
    : '';
  const header = [
    `# OptiAlign Report Export (${report.syntheticLabel})`,
    `# Report ID: ${report.id}`,
    `# Title: ${report.title}`,
    `# Generated At: ${report.createdAt}`,
    `# App Version: ${report.appVersion} | Report Rule Summary: ${report.ruleVersion}`,
    ...(expRuleMapEntries
      ? [`# Experiment Rule Versions: ${report.experimentRuleSummary ?? report.ruleVersion} | [${expRuleMapEntries}]`]
      : []),
    `# Linked Benchmark Rule Version: ${report.benchmarkRuleVersion ?? 'NONE (Separate)'}`,
    ...(comp
      ? [
          `# Benchmark ID: ${comp.benchmarkId} | Seeds (${comp.seedCount ?? 1}): ${(comp.seedsExecuted ?? [comp.seed]).join(' ')}`,
        ]
      : []),
    ...(dedup
      ? [
          `# Duplicate Audit: total=${dedup.totalExecutedCases}, unique=${dedup.uniqueObservationFrames}, repeated=${dedup.repeatedObservations}, valid_unique=${dedup.validUniqueObservations}, excluded_unique=${dedup.excludedUniqueObservations}`,
        ]
      : []),
    ...report.limitations.map((lim) => `# Limitation: ${lim}`),
  ];
  const cols = [
    'metric_label',
    'value_display',
    'source_experiment_id',
    'dataset_source',
    'rule_version',
    'benchmark_seed',
    'calculation_method',
    'numerator',
    'denominator',
    'execution_timestamp',
  ];
  const rows = report.traceability.map((t) =>
    [
      t.metricLabel,
      t.valueDisplay,
      t.sourceExperimentId,
      t.datasetSource,
      t.ruleVersion,
      t.benchmarkSeed ?? 'N/A',
      t.calculationMethod,
      t.numerator ?? 'N/A',
      t.denominator ?? 'N/A',
      t.executionTimestamp,
    ]
      .map((cell) => {
        const s = String(cell);
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      })
      .join(','),
  );
  return [...header, cols.join(','), ...rows].join('\r\n');
}
