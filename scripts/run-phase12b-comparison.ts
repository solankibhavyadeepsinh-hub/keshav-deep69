import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FROZEN_VALIDATION_CONFIG } from '../src/validation/frozenValidationConfig.ts';
import {
  buildV1VsV2MarkdownReport,
  PHASE12B_FRESH_UNSEEN_SEEDS,
  runV1VsV2Evaluation,
} from '../src/validation/v1VsV2Comparator.ts';

const currentFile = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(currentFile), '..');

const executedAtIso = new Date().toISOString();
const devRun = runV1VsV2Evaluation({
  seeds: FROZEN_VALIDATION_CONFIG.devSeeds,
  executedAtIso,
});
const unseenRun = runV1VsV2Evaluation({
  seeds: PHASE12B_FRESH_UNSEEN_SEEDS,
  executedAtIso,
});

const outJsonPath = path.join(repoRoot, 'phase12b-v1-vs-v2-results.json');
const outMdPath = path.join(repoRoot, 'PHASE12B_COMPARISON_REPORT.md');

fs.writeFileSync(
  outJsonPath,
  `${JSON.stringify(
    {
      schema: 'optialign.phase12b.v1_vs_v2.v1',
      provenance: unseenRun.provenanceLabel,
      devRun,
      unseenRun,
    },
    null,
    2,
  )}\n`,
  'utf8',
);
fs.writeFileSync(outMdPath, buildV1VsV2MarkdownReport(devRun, unseenRun), 'utf8');

console.log(
  JSON.stringify(
    {
      status: 'COMPLETED',
      unseenSeeds: unseenRun.seedsExecuted,
      totalCases: unseenRun.totalCases,
      proxyGuardedEvaluations: unseenRun.zeroLeakageGuard.proxyGuardedEvaluations,
      forbiddenReadAttempts: unseenRun.zeroLeakageGuard.forbiddenReadAttempts,
      v1: {
        coverage: unseenRun.v1.decisionCoverage.display,
        decisiveAcc: unseenRun.v1.decisiveAccuracy.display,
        unsafeCorr: unseenRun.v1.unsafeCorrectionRate.display,
        falseCorr: unseenRun.v1.falseCorrectionRate.display,
        falseHold: unseenRun.v1.falseHoldMissedShiftRate.display,
        unnecAbst: unseenRun.v1.unnecessaryAbstentionRate.display,
      },
      v2: {
        coverage: unseenRun.v2.decisionCoverage.display,
        decisiveAcc: unseenRun.v2.decisiveAccuracy.display,
        unsafeCorr: unseenRun.v2.unsafeCorrectionRate.display,
        falseCorr: unseenRun.v2.falseCorrectionRate.display,
        falseHold: unseenRun.v2.falseHoldMissedShiftRate.display,
        unnecAbst: unseenRun.v2.unnecessaryAbstentionRate.display,
      },
      regressionsCount: unseenRun.regressionsObserved.length,
      improvementsCount: unseenRun.improvementsObserved.length,
      outputs: ['phase12b-v1-vs-v2-results.json', 'PHASE12B_COMPARISON_REPORT.md'],
    },
    null,
    2,
  ),
);
