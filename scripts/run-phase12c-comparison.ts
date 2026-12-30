import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildPhase12CMarkdownReport,
  exportPhase12CCasesCsv,
  runPhase12CEvaluation,
} from '../src/validation/v1V2V21Comparator.ts';

const currentFile = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(currentFile), '..');

const bundle = runPhase12CEvaluation();

const summaryWithoutRawRows = {
  schema: 'optialign.phase12c.v1_v2_v21.v1',
  provenanceLabel: bundle.provenanceLabel,
  executedAtIso: bundle.executedAtIso,
  ruleVersions: bundle.ruleVersions,
  v21FrozenThresholds: bundle.v21FrozenThresholds,
  referenceToleranceUrad: bundle.referenceToleranceUrad,
  zeroLeakageGuard: bundle.zeroLeakageGuard,
  devBenchmarkSummary: bundle.devBenchmarkSummary,
  freshUnseenSummary: bundle.freshUnseenSummary,
  alternativeModelRobustnessSummary: bundle.alternativeModelRobustnessSummary,
  improvementsV21VsV1: bundle.improvementsV21VsV1,
  improvementsV21VsV2: bundle.improvementsV21VsV2,
  regressionsV21VsV1: bundle.regressionsV21VsV1,
  regressionsV21VsV2: bundle.regressionsV21VsV2,
};

fs.writeFileSync(
  path.join(repoRoot, 'phase12c-v1-v2-v21-results.json'),
  `${JSON.stringify(summaryWithoutRawRows, null, 2)}\n`,
  'utf8',
);
fs.writeFileSync(
  path.join(repoRoot, 'phase12c-unseen-cases.csv'),
  exportPhase12CCasesCsv(bundle.freshUnseenCases, 'OptiAlign Phase 12C Fresh Unseen Cases (9501-9505)'),
  'utf8',
);
fs.writeFileSync(
  path.join(repoRoot, 'phase12c-robustness-cases.csv'),
  exportPhase12CCasesCsv(bundle.robustnessCases, 'OptiAlign Phase 12C Alternative-Model Robustness Cases (9601-9603)'),
  'utf8',
);
fs.writeFileSync(
  path.join(repoRoot, 'PHASE12C_COMPARISON_REPORT.md'),
  buildPhase12CMarkdownReport(bundle),
  'utf8',
);

console.log(
  JSON.stringify(
    {
      status: 'COMPLETED',
      unseenSeeds: bundle.freshUnseenSummary.seeds,
      unseenCases: bundle.freshUnseenSummary.totalCases,
      robustnessSeeds: bundle.alternativeModelRobustnessSummary.seeds,
      robustnessCases: bundle.alternativeModelRobustnessSummary.totalCases,
      proxyGuardedEvaluations: bundle.zeroLeakageGuard.proxyGuardedEvaluations,
      forbiddenReadAttempts: bundle.zeroLeakageGuard.forbiddenReadAttempts,
      v1: {
        cov: bundle.freshUnseenSummary.v1.metrics.decisionCoverage.display,
        acc: bundle.freshUnseenSummary.v1.metrics.decisiveAccuracy.display,
        unsafe: bundle.freshUnseenSummary.v1.metrics.unsafeCorrectionRate.display,
        trimViol: bundle.freshUnseenSummary.v1.trimAudit.nonNullNonActionTrimViolations.display,
      },
      v2: {
        cov: bundle.freshUnseenSummary.v2.metrics.decisionCoverage.display,
        acc: bundle.freshUnseenSummary.v2.metrics.decisiveAccuracy.display,
        unsafe: bundle.freshUnseenSummary.v2.metrics.unsafeCorrectionRate.display,
        trimViol: bundle.freshUnseenSummary.v2.trimAudit.nonNullNonActionTrimViolations.display,
      },
      v21: {
        cov: bundle.freshUnseenSummary.v21.metrics.decisionCoverage.display,
        acc: bundle.freshUnseenSummary.v21.metrics.decisiveAccuracy.display,
        unsafe: bundle.freshUnseenSummary.v21.metrics.unsafeCorrectionRate.display,
        trimViol: bundle.freshUnseenSummary.v21.trimAudit.nonNullNonActionTrimViolations.display,
      },
      robustness: {
        v1Acc: bundle.alternativeModelRobustnessSummary.v1.metrics.decisiveAccuracy.display,
        v2Acc: bundle.alternativeModelRobustnessSummary.v2.metrics.decisiveAccuracy.display,
        v21Acc: bundle.alternativeModelRobustnessSummary.v21.metrics.decisiveAccuracy.display,
        v1Unsafe: bundle.alternativeModelRobustnessSummary.v1.metrics.unsafeCorrectionRate.display,
        v2Unsafe: bundle.alternativeModelRobustnessSummary.v2.metrics.unsafeCorrectionRate.display,
        v21Unsafe: bundle.alternativeModelRobustnessSummary.v21.metrics.unsafeCorrectionRate.display,
      },
      regressionsVsV1: bundle.regressionsV21VsV1.length,
      regressionsVsV2: bundle.regressionsV21VsV2.length,
    },
    null,
    2,
  ),
);
