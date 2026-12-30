import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FROZEN_VALIDATION_CONFIG } from '../src/validation/frozenValidationConfig.ts';
import {
  buildIndependentValidationMarkdownReport,
  exportFailureRegisterCsv,
  exportValidationCasesCsv,
  runIndependentValidation,
} from '../src/validation/independentValidator.ts';

const currentFile = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(currentFile), '..');

// Fixed execution timestamp optional via CLI arg; otherwise current UTC timestamp
const run = runIndependentValidation({
  config: FROZEN_VALIDATION_CONFIG,
  seeds: FROZEN_VALIDATION_CONFIG.heldOutSeeds,
});

const outConfigPath = path.join(repoRoot, 'validation-config.json');
const outResultsPath = path.join(repoRoot, 'independent-validation-results.json');
const outCasesCsvPath = path.join(repoRoot, 'independent-validation-cases.csv');
const outFailuresCsvPath = path.join(repoRoot, 'validation-failure-register.csv');
const outReportMdPath = path.join(repoRoot, 'INDEPENDENT_VALIDATION_REPORT.md');

fs.writeFileSync(outConfigPath, `${JSON.stringify(run.config, null, 2)}\n`, 'utf8');
fs.writeFileSync(
  outResultsPath,
  `${JSON.stringify(
    {
      schema: 'optialign.phase10.independent_validation.v1',
      provenance: run.summary.provenanceLabel,
      summary: run.summary,
    },
    null,
    2,
  )}\n`,
  'utf8',
);
fs.writeFileSync(outCasesCsvPath, exportValidationCasesCsv(run), 'utf8');
fs.writeFileSync(outFailuresCsvPath, exportFailureRegisterCsv(run), 'utf8');
fs.writeFileSync(outReportMdPath, buildIndependentValidationMarkdownReport(run), 'utf8');

console.log(
  JSON.stringify(
    {
      status: 'COMPLETED',
      provenance: run.summary.provenanceLabel,
      totalCases: run.summary.datasetTotals.totalCases,
      uniqueObservableFrames: run.summary.datasetTotals.uniqueObservableFrames,
      duplicateObservableFrames: run.summary.datasetTotals.duplicateObservableFrames,
      proxyGuardedEvaluations: run.summary.zeroLeakageGuard.proxyGuardedEvaluations,
      forbiddenReadAttempts: run.summary.zeroLeakageGuard.forbiddenReadAttempts,
      methodADecisiveAccuracy: run.summary.methodA.decisiveAccuracy.display,
      methodBDecisiveAccuracy: run.summary.methodB.decisiveAccuracy.display,
      methodBDecisionCoverage: run.summary.methodB.decisionCoverage.display,
      flaggedFailureCases: run.failureRegister.length,
      deliverables: [
        'validation-config.json',
        'independent-validation-results.json',
        'independent-validation-cases.csv',
        'validation-failure-register.csv',
        'INDEPENDENT_VALIDATION_REPORT.md',
      ],
    },
    null,
    2,
  ),
);
