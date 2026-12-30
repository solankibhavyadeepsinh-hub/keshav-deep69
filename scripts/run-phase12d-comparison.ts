import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  formatPhase12DCasesCsv,
  type Phase12DComparisonBundle,
  type Phase12DMethodSummary,
  type Phase12DSliceRow,
  runPhase12DComparison,
} from '../src/validation/phase12dComparator.ts';

function formatMethodRow(label: string, s: Phase12DMethodSummary): string {
  return `| ${label} | ${s.metrics.decisiveAccuracy.display} | ${s.metrics.decisionCoverage.display} | ${s.metrics.unsafeCorrectionRate.display} | ${s.unsafeHoldRate.display} | ${s.totalUnsafeActionRate.display} | ${s.metrics.falseCorrectionRate.display} | ${s.metrics.falseHoldMissedShiftRate.display} | ${s.metrics.safeAbstentionRate.display} | ${s.metrics.unnecessaryAbstentionRate.display} | ${s.trimAudit.nonNullNonActionTrimViolations.numerator}/${s.trimAudit.nonNullNonActionTrimViolations.denominator} |`;
}

function formatSliceTable(rows: readonly Phase12DSliceRow[]): string {
  const header =
    '| Slice | N | Control Unsafe Corr | V2.2-65 Unsafe Corr | V2.2-62 Unsafe Corr | Control Unsafe HOLD | V2.2-65 Unsafe HOLD | V2.2-62 Unsafe HOLD | Control Cov | V2.2-65 Cov | V2.2-62 Cov | Control Acc | V2.2-65 Acc | V2.2-62 Acc |\n' +
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';

  const body = rows.map(
    (r) =>
      `| ${r.key} | ${r.totalCases} | ${r.control.metrics.unsafeCorrectionRate.display} | ${r.v22Safe65.metrics.unsafeCorrectionRate.display} | ${r.v22Balanced62.metrics.unsafeCorrectionRate.display} | ${r.control.unsafeHoldRate.display} | ${r.v22Safe65.unsafeHoldRate.display} | ${r.v22Balanced62.unsafeHoldRate.display} | ${r.control.metrics.decisionCoverage.display} | ${r.v22Safe65.metrics.decisionCoverage.display} | ${r.v22Balanced62.metrics.decisionCoverage.display} | ${r.control.metrics.decisiveAccuracy.display} | ${r.v22Safe65.metrics.decisiveAccuracy.display} | ${r.v22Balanced62.metrics.decisiveAccuracy.display} |`,
  );

  return [header, ...body].join('\n');
}

function buildMarkdownReport(bundle: Phase12DComparisonBundle): string {
  const tableHeader =
    '| Method | Decisive Accuracy | Coverage | Unsafe Corrections | Unsafe HOLDs | Total Unsafe | False Corrections | False HOLD Misses | Safe Abstention | Unnecessary Abstention | Non-Action Non-Null Trims |\n' +
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';

  return `# Phase 12D Safety-First Validation Report

**Provenance Notice:** ${bundle.provenanceLabel}
**Executed At:** ${bundle.executedAtIso}
**Control Rule Version:** \`${bundle.ruleVersions.control}\` (V2 decisions + V2.1 non-action null trims)
**Primary Safety Candidate:** \`${bundle.ruleVersions.v22Safe65}\` (65% verify brightness floor, strict \`sigma_I^2 >= 0.25\` verify gate, V2 pitch-marker yaw consistency, null non-action trims)
**Secondary Sensitivity Candidate:** \`${bundle.ruleVersions.v22Balanced62}\` (62% verify brightness floor, identical safety & null-trim structure)
**Excluded-Seed Disjointness Verified:** ${bundle.excludedSeedsVerifiedDisjoint ? 'PASS' : 'FAIL'}
**Zero Label Leakage Guard:** ${bundle.zeroLeakageGuard.proxyGuardedEvaluations} Proxy-guarded calls, ${bundle.zeroLeakageGuard.forbiddenReadAttempts} forbidden read attempts

## 1. Fresh Unseen Standard Benchmark (Seeds ${bundle.freshStandardSummary.seeds.join(', ')}, N=${bundle.freshStandardSummary.totalCases})

- Unique Case IDs: ${bundle.freshStandardSummary.uniqueCaseIds} / ${bundle.freshStandardSummary.totalCases} (Duplicate Case IDs: ${bundle.freshStandardSummary.duplicateCaseIds})

${tableHeader}
${formatMethodRow('Control (V2+NullTrim)', bundle.freshStandardSummary.control)}
${formatMethodRow('V2.2 (65% Floor)', bundle.freshStandardSummary.v22Safe65)}
${formatMethodRow('V2.2-62 (62% Floor)', bundle.freshStandardSummary.v22Balanced62)}

### Scenario Breakdown (Fresh Standard)

${formatSliceTable(bundle.freshStandardSummary.scenarioBreakdown)}

## 2. Alternative-Model & Attenuation Robustness Suite (Seeds ${bundle.robustnessSummary.seeds.join(', ')}, N=${bundle.robustnessSummary.totalCases})

- Unique Case IDs (Full Regime Identifiers): ${bundle.robustnessSummary.uniqueCaseIds} / ${bundle.robustnessSummary.totalCases} (Duplicate Case IDs: ${bundle.robustnessSummary.duplicateCaseIds})

${tableHeader}
${formatMethodRow('Control (V2+NullTrim)', bundle.robustnessSummary.control)}
${formatMethodRow('V2.2 (65% Floor)', bundle.robustnessSummary.v22Safe65)}
${formatMethodRow('V2.2-62 (62% Floor)', bundle.robustnessSummary.v22Balanced62)}

### Regime Breakdown (Alternative-Model Robustness)

${formatSliceTable(bundle.robustnessSummary.regimeBreakdown)}

## 3. Improvements & Regressions vs Control

### V2.2 (65% Floor) — Improvements
${bundle.improvementsSafe65VsControl.length > 0 ? bundle.improvementsSafe65VsControl.map((s) => `- ${s}`).join('\n') : '- None recorded'}

### V2.2 (65% Floor) — Regressions (Reported Unfiltered)
${bundle.regressionsSafe65VsControl.length > 0 ? bundle.regressionsSafe65VsControl.map((s) => `- ${s}`).join('\n') : '- None recorded'}

### V2.2-62 (62% Floor) — Improvements
${bundle.improvementsBalanced62VsControl.length > 0 ? bundle.improvementsBalanced62VsControl.map((s) => `- ${s}`).join('\n') : '- None recorded'}

### V2.2-62 (62% Floor) — Regressions (Reported Unfiltered)
${bundle.regressionsBalanced62VsControl.length > 0 ? bundle.regressionsBalanced62VsControl.map((s) => `- ${s}`).join('\n') : '- None recorded'}

## 4. Development Reference Audit (Seeds ${bundle.devCalibrationSummary.standardSeeds.join(', ')} Standard / ${bundle.devCalibrationSummary.robustnessSeeds.join(', ')} Robustness)

- Dev Standard (N=${bundle.devCalibrationSummary.standardCases}): Control unsafe=${bundle.devCalibrationSummary.controlStd.totalUnsafeActionRate.display}, V2.2-65 unsafe=${bundle.devCalibrationSummary.v22Safe65Std.totalUnsafeActionRate.display}, V2.2-62 unsafe=${bundle.devCalibrationSummary.v22Balanced62Std.totalUnsafeActionRate.display}
- Dev Robustness (N=${bundle.devCalibrationSummary.robustnessCases}): Control unsafe=${bundle.devCalibrationSummary.controlRob.totalUnsafeActionRate.display}, V2.2-65 unsafe=${bundle.devCalibrationSummary.v22Safe65Rob.totalUnsafeActionRate.display}, V2.2-62 unsafe=${bundle.devCalibrationSummary.v22Balanced62Rob.totalUnsafeActionRate.display}
`;
}

const bundle = runPhase12DComparison();
const root = process.cwd();

writeFileSync(
  join(root, 'phase12d-comparison-results.json'),
  JSON.stringify(bundle, null, 2),
  'utf8',
);
writeFileSync(
  join(root, 'phase12d-unseen-cases.csv'),
  formatPhase12DCasesCsv(bundle.freshStandardCases),
  'utf8',
);
writeFileSync(
  join(root, 'phase12d-robustness-cases.csv'),
  formatPhase12DCasesCsv(bundle.robustnessCases),
  'utf8',
);
writeFileSync(
  join(root, 'PHASE12D_COMPARISON_REPORT.md'),
  buildMarkdownReport(bundle),
  'utf8',
);

console.log('=== PHASE 12D VALIDATION COMPLETE ===');
console.log('Excluded seeds disjoint:', bundle.excludedSeedsVerifiedDisjoint);
console.log('Proxy calls / leakage attempts:', bundle.zeroLeakageGuard.proxyGuardedEvaluations, '/', bundle.zeroLeakageGuard.forbiddenReadAttempts);
console.log('Fresh Standard unique IDs:', bundle.freshStandardSummary.uniqueCaseIds, '/', bundle.freshStandardSummary.totalCases, 'duplicates:', bundle.freshStandardSummary.duplicateCaseIds);
console.log('Robustness unique IDs:', bundle.robustnessSummary.uniqueCaseIds, '/', bundle.robustnessSummary.totalCases, 'duplicates:', bundle.robustnessSummary.duplicateCaseIds);
console.log('Fresh Standard Unsafe (Corr / HOLD / Total):');
console.log('  Control:', bundle.freshStandardSummary.control.metrics.unsafeCorrectionRate.display, '|', bundle.freshStandardSummary.control.unsafeHoldRate.display, '|', bundle.freshStandardSummary.control.totalUnsafeActionRate.display);
console.log('  V2.2-65:', bundle.freshStandardSummary.v22Safe65.metrics.unsafeCorrectionRate.display, '|', bundle.freshStandardSummary.v22Safe65.unsafeHoldRate.display, '|', bundle.freshStandardSummary.v22Safe65.totalUnsafeActionRate.display);
console.log('  V2.2-62:', bundle.freshStandardSummary.v22Balanced62.metrics.unsafeCorrectionRate.display, '|', bundle.freshStandardSummary.v22Balanced62.unsafeHoldRate.display, '|', bundle.freshStandardSummary.v22Balanced62.totalUnsafeActionRate.display);
console.log('Robustness Unsafe (Corr / HOLD / Total):');
console.log('  Control:', bundle.robustnessSummary.control.metrics.unsafeCorrectionRate.display, '|', bundle.robustnessSummary.control.unsafeHoldRate.display, '|', bundle.robustnessSummary.control.totalUnsafeActionRate.display);
console.log('  V2.2-65:', bundle.robustnessSummary.v22Safe65.metrics.unsafeCorrectionRate.display, '|', bundle.robustnessSummary.v22Safe65.unsafeHoldRate.display, '|', bundle.robustnessSummary.v22Safe65.totalUnsafeActionRate.display);
console.log('  V2.2-62:', bundle.robustnessSummary.v22Balanced62.metrics.unsafeCorrectionRate.display, '|', bundle.robustnessSummary.v22Balanced62.unsafeHoldRate.display, '|', bundle.robustnessSummary.v22Balanced62.totalUnsafeActionRate.display);
