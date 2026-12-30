import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPresetExperiments } from '../src/data/syntheticExperiments.ts';
import {
  buildReportCsv,
  computeLocalAnalytics,
  generateLocalReportSnapshot,
} from '../src/utils/reportEngine.ts';

describe('OptiAlign Phase 6 Reports & Research Analytics', () => {
  const presets = createPresetExperiments();

  it('handles empty experiments cleanly with N/A rates and zero fabricated values', () => {
    const emptyAnalytics = computeLocalAnalytics([], []);
    assert.equal(emptyAnalytics.experimentCount, 0);
    assert.equal(emptyAnalytics.falseRecommendationRate.percent, null);
    assert.match(emptyAnalytics.falseRecommendationRate.display, /^N\/A/);
    assert.equal(emptyAnalytics.missedSimulatedShiftRate.percent, null);

    const emptyReport = generateLocalReportSnapshot(
      {
        title: 'Empty Check',
        reportType: 'single',
        experimentIds: ['NON-EXISTENT'],
        selectedSections: ['executive-summary', 'traceability'],
        reviewerNotes: '',
        save: false,
      },
      [],
      [],
    );
    assert.equal(emptyReport.syntheticLabel, 'SYNTHETIC SIMULATION — NOT FIELD VALIDATED');
    assert.equal(emptyReport.sourceExperimentIds.length, 0);
    assert.match(emptyReport.executiveSummary, /N\/A/);
  });

  it('computes accurate analytics and full traceability from stored presets and exports CSV', () => {
    const analytics = computeLocalAnalytics(presets, []);
    assert.equal(analytics.experimentCount, presets.length);
    assert.equal(analytics.scenarioDistribution.length, 5);
    assert.ok(analytics.falseRecommendationRate.denominator > 0);
    assert.ok(analytics.missedSimulatedShiftRate.denominator > 0);

    const snap = generateLocalReportSnapshot(
      {
        title: 'Phase 6 Verification Report',
        reportType: 'single',
        experimentIds: [presets[0].id, presets[2].id],
        selectedSections: ['executive-summary', 'configuration', 'decisions', 'traceability', 'limitations'],
        reviewerNotes: 'Verified synthetic trace.',
        save: false,
      },
      presets,
      [],
    );

    assert.equal(snap.syntheticLabel, 'SYNTHETIC SIMULATION — NOT FIELD VALIDATED');
    assert.deepEqual(snap.sourceExperimentIds, [presets[0].id, presets[2].id]);
    assert.ok(snap.traceability.length >= 3);
    assert.ok(snap.traceability.every((t) => t.sourceExperimentId && t.ruleVersion && t.executionTimestamp));

    const csv = buildReportCsv(snap);
    assert.match(csv, /SYNTHETIC SIMULATION/);
    assert.ok(csv.includes(presets[0].id));
    assert.ok(csv.includes(snap.id));
  });
});
