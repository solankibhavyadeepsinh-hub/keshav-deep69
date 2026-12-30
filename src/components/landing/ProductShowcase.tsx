import React, { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { createPresetExperiments, SYNTHETIC_PROJECTS } from '../../data/syntheticExperiments';
import { evaluateBrightnessBaseline } from '../../utils/benchmarkEngine';
import {
  DEFAULT_SIMULATION_ALGORITHM_MODE,
  evaluateWithSimulationAlgorithm,
} from '../../utils/simulationEngineSelector';
import { generateLocalReportSnapshot } from '../../utils/reportEngine';
import { OpticalBenchCanvas } from '../optical/OpticalBenchCanvas';
import { Button } from '../ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../ui/DecisionBadges';
import { ProvenanceTag } from '../ui/ProvenanceTag';

type ShowcaseTabId = 'workspace' | 'inspector' | 'comparison' | 'failures' | 'reports';

interface ProductShowcaseProps {
  onOpenWorkspace: () => void;
  demoOnly?: boolean;
}

export const ProductShowcase: React.FC<ProductShowcaseProps> = ({
  onOpenWorkspace,
  demoOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState<ShowcaseTabId>('workspace');

  const publicPresets = useMemo(() => createPresetExperiments(), []);
  const project = SYNTHETIC_PROJECTS[0];
  const sampleExp = publicPresets[2] ?? publicPresets[0];
  const sampleFrame = sampleExp.frames[Math.min(38, sampleExp.frames.length - 1)];
  const attenuationExp = publicPresets[1] ?? publicPresets[0];
  const attenuationFrame = attenuationExp.frames[Math.min(38, attenuationExp.frames.length - 1)];

  const sampleEval = useMemo(
    () =>
      evaluateWithSimulationAlgorithm(
        sampleFrame,
        project,
        DEFAULT_SIMULATION_ALGORITHM_MODE,
      ),
    [project, sampleFrame],
  );
  const attenEvalA = useMemo(
    () => evaluateBrightnessBaseline(attenuationFrame),
    [attenuationFrame],
  );
  const attenEvalB = useMemo(
    () =>
      evaluateWithSimulationAlgorithm(
        attenuationFrame,
        project,
        DEFAULT_SIMULATION_ALGORITHM_MODE,
      ),
    [attenuationFrame, project],
  );

  const sampleReport = useMemo(
    () =>
      generateLocalReportSnapshot(
        {
          title: 'Preset Synthetic Traceability Preview',
          reportType: 'single',
          experimentIds: [sampleExp.id],
          benchmarkRunId: null,
          selectedSections: ['executive-summary', 'decisions', 'traceability'],
          reviewerNotes: 'Public preset demonstration preview — no user database records included.',
          save: false,
        },
        [sampleExp],
        [],
      ),
    [sampleExp],
  );

  const tabs: { id: ShowcaseTabId; label: string; moduleTag: string }[] = [
    { id: 'workspace', label: 'Simulation Workspace', moduleTag: 'OpticalBenchCanvas' },
    { id: 'inspector', label: 'Decision Inspector', moduleTag: 'V2.2-65' },
    { id: 'comparison', label: 'Comparative Analysis', moduleTag: 'Method A vs Method B' },
    { id: 'failures', label: 'Disagreements & Uncertainty', moduleTag: 'Disagreements & Uncertainty' },
    { id: 'reports', label: 'Research Reports', moduleTag: 'Evidence Traceability' },
  ];

  return (
    <div
      style={{
        backgroundColor: 'var(--surface-primary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '6px',
      }}
    >
      {/* Tab Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1 flex-wrap" role="tablist" aria-label="Product showcase views">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className="px-2.5 py-1.5 text-[11.5px] font-medium cursor-pointer transition-colors duration-150"
                style={{
                  borderRadius: '4px',
                  backgroundColor: active ? 'var(--surface-elevated)' : 'transparent',
                  color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                  border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <Button size="sm" variant="primary" onClick={onOpenWorkspace}>
          <span>{demoOnly ? 'Try Live Demo' : 'Open Full Workspace'}</span>
          <ArrowUpRight size={13} />
        </Button>
      </div>

      {/* Authentic Component / Output Stage */}
      <div className="p-4">
        {activeTab === 'workspace' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <div style={{ color: 'var(--text-secondary)' }}>
                Real <code className="font-mono-tech">OpticalBenchCanvas</code> rendered on public educational preset{' '}
                <span className="font-mono-tech" style={{ color: 'var(--accent-cyan)' }}>{sampleExp.id}</span> at{' '}
                <span className="font-mono-tech">T = {sampleFrame.tSec.toFixed(1)} s</span>.
              </div>
              <ProvenanceTag provenance="simulated-input" compact />
            </div>
            <div
              className="h-[220px] sm:h-[360px] overflow-hidden"
              style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
            >
              <OpticalBenchCanvas
                project={project}
                frame={sampleFrame}
                controlLoopEnabled={sampleExp.profile.controlLoopEnabled}
                showGrid
                showAnnotations
                showVectorOverlay
                compactMode
                headerLabel="SHOWCASE · PRESET"
              />
            </div>
          </div>
        )}

        {activeTab === 'inspector' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[12px]">
            <div
              className="p-4 space-y-3"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>
                  Why This Action · {sampleExp.id}
                </span>
                <DecisionStateBadge state={sampleEval.decisionState} />
              </div>
              <div className="text-[14px] font-semibold">{sampleEval.recommendationTitle}</div>
              <p style={{ color: 'var(--text-secondary)' }}>{sampleEval.reason}</p>
              <div className="pt-2 space-y-1" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                {sampleEval.supportingObservations.map((obs) => (
                  <div key={obs} className="font-mono-tech text-[11px]" style={{ color: 'var(--text-primary)' }}>
                    • {obs}
                  </div>
                ))}
              </div>
            </div>

            <div
              className="p-4 space-y-3"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10.5px] uppercase" style={{ color: 'var(--text-muted)' }}>
                  Qualitative Evidence Inspector
                </span>
                <EvidenceStateBadge state={sampleEval.evidenceState} />
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>{sampleEval.evidenceExplanation}</p>
              <div className="space-y-1.5 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                {sampleEval.rulesTrace.map((rule) => (
                  <div
                    key={rule.label}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5"
                    style={{
                      backgroundColor: 'var(--surface-primary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  >
                    <span className="font-medium">{rule.label}</span>
                    <span className="font-mono-tech text-[11px]" style={{ color: 'var(--accent-cyan)' }}>
                      {rule.observation}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'comparison' && (
          <div className="space-y-3 text-[12px]">
            <div style={{ color: 'var(--text-secondary)' }}>
              Identical synthetic frame from preset{' '}
              <span className="font-mono-tech" style={{ color: 'var(--accent-cyan)' }}>{attenuationExp.id}</span>{' '}
              ({attenuationFrame.relativeBrightnessPct?.toFixed(1)}% brightness, {attenuationFrame.markerObservationUrad?.toFixed(1)} µrad marker):
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className="p-4 space-y-2"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[11px] uppercase" style={{ color: 'var(--text-muted)' }}>
                    Method A · Brightness-Only Baseline
                  </span>
                  <DecisionStateBadge state={attenEvalA.decisionState} />
                </div>
                <p style={{ color: 'var(--text-secondary)' }}>{attenEvalA.reason}</p>
              </div>

              <div
                className="p-4 space-y-2"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--accent-cyan-border)',
                  borderRadius: '4px',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[11px] uppercase" style={{ color: 'var(--accent-cyan)' }}>
                    Method B · OptiAlign Safety-First (V2.2-65)
                  </span>
                  <DecisionStateBadge state={attenEvalB.decisionState} />
                </div>
                <p style={{ color: 'var(--text-secondary)' }}>{attenEvalB.reason}</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'failures' && (
          <div
            className="overflow-x-auto"
            style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
          >
            <table className="w-full text-left border-collapse text-[11.5px]">
              <thead style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}>
                <tr>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">Public Preset Case</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">Synthetic Inputs</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">Baseline (Method A)</th>
                  <th className="px-3 py-2 font-medium whitespace-nowrap">OptiAlign (Method B)</th>
                  <th className="px-3 py-2 font-medium">Disagreement Mechanism</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242B32]">
                <tr>
                  <td className="px-3 py-2.5 font-mono-tech whitespace-nowrap" style={{ color: 'var(--accent-cyan)' }}>
                    {attenuationExp.id}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tech whitespace-nowrap">
                    B={attenuationFrame.relativeBrightnessPct?.toFixed(1)}% · Δθ={attenuationFrame.markerObservationUrad?.toFixed(1)} µrad
                  </td>
                  <td className="px-3 py-2.5">
                    <DecisionStateBadge state={attenEvalA.decisionState} />
                  </td>
                  <td className="px-3 py-2.5">
                    <DecisionStateBadge state={attenEvalB.decisionState} />
                  </td>
                  <td className="px-3 py-2.5" style={{ color: 'var(--text-secondary)' }}>
                    Low scalar brightness (30.9%) triggers steering under Method A, whereas Safety-First V2.2-65 requests VERIFY because brightness is below the 65% floor despite modest 12.4 µrad marker error.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {sampleReport.syntheticLabel} · RULE: {sampleReport.ruleVersion}
              </div>
              <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                {sampleReport.traceability.length} TRACEABLE OBSERVATION ROWS
              </span>
            </div>
            <div
              className="overflow-x-auto"
              style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
            >
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}>
                  <tr>
                    <th className="px-3 py-2 font-medium">Metric</th>
                    <th className="px-3 py-2 font-medium">Value</th>
                    <th className="px-3 py-2 font-medium">Source ID</th>
                    <th className="px-3 py-2 font-medium">Calculation Method</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#242B32]">
                  {sampleReport.traceability.slice(0, 4).map((row) => (
                    <tr key={`${row.metricLabel}-${row.sourceExperimentId}`}>
                      <td className="px-3 py-2 font-medium">{row.metricLabel}</td>
                      <td className="px-3 py-2 font-mono-tech" style={{ color: 'var(--accent-cyan)' }}>
                        {row.valueDisplay}
                      </td>
                      <td className="px-3 py-2 font-mono-tech">{row.sourceExperimentId}</td>
                      <td className="px-3 py-2" style={{ color: 'var(--text-secondary)' }}>
                        {row.calculationMethod}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
