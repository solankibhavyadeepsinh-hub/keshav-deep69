import React, { useMemo, useState } from 'react';
import { SYNTHETIC_PROJECTS } from '../../data/syntheticExperiments';
import { TelemetryFrame } from '../../types/optialign';
import {
  buildLandingDemoFrame,
  SIGNATURE_DEMO_PRESETS,
  type SignatureDemoPreset,
  type SignatureDemoPresetId,
} from '../../utils/landingDemoPresets';
import {
  DEFAULT_SIMULATION_ALGORITHM_MODE,
  evaluateWithSimulationAlgorithm,
  getAlgorithmDescriptor,
} from '../../utils/simulationEngineSelector';
import { DecisionStateBadge, EvidenceStateBadge } from '../ui/DecisionBadges';
import { ProvenanceTag } from '../ui/ProvenanceTag';

export type { SignatureDemoPresetId };

interface SignatureDemoPanelProps {
  compact?: boolean;
}

export const SignatureDemoPanel: React.FC<SignatureDemoPanelProps> = ({ compact = false }) => {
  const [selectedPreset, setSelectedPreset] = useState<SignatureDemoPresetId>('nominal-hold');
  const [brightnessPct, setBrightnessPct] = useState<number>(82);
  const [markerUrad, setMarkerUrad] = useState<number>(6);
  const [available, setAvailable] = useState<boolean>(true);
  const [obstruction, setObstruction] = useState<boolean>(false);

  const project = SYNTHETIC_PROJECTS[0];
  const engineDescriptor = getAlgorithmDescriptor(DEFAULT_SIMULATION_ALGORITHM_MODE);

  const applyPreset = (preset: SignatureDemoPreset) => {
    setSelectedPreset(preset.id);
    setBrightnessPct(preset.brightnessPct);
    setMarkerUrad(preset.markerUrad);
    setAvailable(preset.available);
    setObstruction(preset.obstruction);
  };

  const isConflictingMode = selectedPreset === 'conflicting' && available && !obstruction;

  const syntheticFrame: TelemetryFrame = useMemo(
    () =>
      buildLandingDemoFrame({
        brightnessPct,
        markerUrad,
        available,
        obstruction,
        conflictingMode: isConflictingMode,
      }),
    [available, brightnessPct, isConflictingMode, markerUrad, obstruction],
  );

  const evaluation = useMemo(
    () =>
      evaluateWithSimulationAlgorithm(
        syntheticFrame,
        project,
        DEFAULT_SIMULATION_ALGORITHM_MODE,
      ),
    [project, syntheticFrame],
  );

  return (
    <div
      style={{
        backgroundColor: 'var(--surface-primary)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '6px',
      }}
    >
      {/* Top Bar */}
      <div
        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono-tech text-[11px] font-semibold uppercase tracking-wider">
            LIVE ENGINE · {engineDescriptor.shortLabel.toUpperCase()} ({engineDescriptor.ruleVersion})
          </span>
          <ProvenanceTag provenance="simulated-input" compact />
        </div>
        <span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>
          NO PRIVATE WORKSPACE DATA ACCESSED
        </span>
      </div>

      {/* Preset Tabs */}
      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#303941]"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
        role="tablist"
        aria-label="Synthetic observation presets"
      >
        {SIGNATURE_DEMO_PRESETS.map((preset) => {
          const active = selectedPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => applyPreset(preset)}
              className="px-3.5 py-2.5 text-left cursor-pointer transition-colors duration-150"
              style={{
                backgroundColor: active ? 'var(--surface-elevated)' : 'var(--surface-primary)',
                borderBottom: active ? '2px solid var(--accent-cyan)' : '2px solid transparent',
              }}
            >
              <div
                className="text-[12px] font-semibold"
                style={{ color: active ? 'var(--accent-cyan)' : 'var(--text-primary)' }}
              >
                {preset.label}
              </div>
              <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                {preset.summary}
              </div>
            </button>
          );
        })}
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-[#303941]">
        {/* Interactive Synthetic Inputs */}
        <div className="p-4 space-y-4">
          <div className="flex items-center justify-between gap-2 whitespace-nowrap">
            <h3 className="font-mono-tech text-[11px] uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
              Synthetic Inputs · T = 6.0 s
            </h3>
            <span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>
              DIRECT RULE
            </span>
          </div>

          <div className="space-y-3 text-[12px]">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="demo-brightness" style={{ color: 'var(--text-secondary)' }}>
                  Relative Brightness
                </label>
                <span className="font-mono-tech tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {available ? `${obstruction ? 0 : brightnessPct}%` : 'UNAVAILABLE'}
                </span>
              </div>
              <input
                id="demo-brightness"
                type="range"
                min={0}
                max={100}
                step={1}
                disabled={!available || obstruction}
                value={brightnessPct}
                onChange={(e) => {
                  setBrightnessPct(Number(e.target.value));
                  setSelectedPreset('reduced-brightness');
                }}
                className="w-full accent-[#61C8D5] cursor-pointer disabled:opacity-40"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="demo-marker" style={{ color: 'var(--text-secondary)' }}>
                  Marker Observation (Δθ)
                </label>
                <span className="font-mono-tech tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {available && !obstruction ? `${markerUrad} µrad` : 'UNAVAILABLE'}
                </span>
              </div>
              <input
                id="demo-marker"
                type="range"
                min={-250}
                max={250}
                step={5}
                disabled={!available || obstruction}
                value={markerUrad}
                onChange={(e) => setMarkerUrad(Number(e.target.value))}
                className="w-full accent-[#61C8D5] cursor-pointer disabled:opacity-40"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={available}
                onClick={() => setAvailable((v) => !v)}
                className="px-2.5 py-2 text-left cursor-pointer text-[11px]"
                style={{
                  borderRadius: '4px',
                  backgroundColor: available ? 'var(--accent-cyan-dim)' : 'var(--surface-secondary)',
                  border: available
                    ? '1px solid var(--accent-cyan-border)'
                    : '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ color: 'var(--text-muted)' }}>Data Available</div>
                <div className="font-mono-tech font-medium" style={{ color: available ? 'var(--accent-cyan)' : 'var(--status-error)' }}>
                  {available ? 'TRUE' : 'MISSING'}
                </div>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={obstruction}
                onClick={() => setObstruction((v) => !v)}
                className="px-2.5 py-2 text-left cursor-pointer text-[11px]"
                style={{
                  borderRadius: '4px',
                  backgroundColor: obstruction ? 'var(--status-error-dim)' : 'var(--surface-secondary)',
                  border: obstruction
                    ? '1px solid var(--status-error-border)'
                    : '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ color: 'var(--text-muted)' }}>Obstruction</div>
                <div className="font-mono-tech font-medium" style={{ color: obstruction ? 'var(--status-error)' : 'var(--text-secondary)' }}>
                  {obstruction ? 'OCCLUDED' : 'CLEAR'}
                </div>
              </button>
            </div>
          </div>

          {!compact && (
            <div
              className="p-2.5 text-[11px] leading-relaxed"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
                color: 'var(--text-secondary)',
              }}
            >
              Adjust sliders or switch scenarios above to observe how{' '}
              <code className="font-mono-tech">Safety-First V2.2-65</code> matches the workspace
              default engine. At 60% brightness (below the 65% floor), both 6 µrad and 148 µrad
              marker observations return <code className="font-mono-tech">VERIFY</code>.
            </div>
          )}
        </div>

        {/* Decision & Reasoning Output */}
        <div className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <DecisionStateBadge state={evaluation.decisionState} />
              <EvidenceStateBadge state={evaluation.evidenceState} />
            </div>
            <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
              VALIDITY: {evaluation.dataValidity}
            </span>
          </div>

          <div>
            <h4 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {evaluation.recommendationTitle}
            </h4>
            <p className="text-[12.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {evaluation.reason}
            </p>
            <p className="text-[11.5px] mt-2" style={{ color: 'var(--text-muted)' }}>
              Evidence assessment: {evaluation.evidenceExplanation}
            </p>
          </div>

          <div
            className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#303941] text-[11.5px]"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <div className="p-3 space-y-1.5">
              <div className="font-mono-tech text-[10px] uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
                Supporting Observations
              </div>
              <ul className="space-y-1">
                {evaluation.supportingObservations.map((item) => (
                  <li key={item} className="font-mono-tech text-[11px]" style={{ color: 'var(--text-primary)' }}>
                    • {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3 space-y-1.5">
              <div className="font-mono-tech text-[10px] uppercase tracking-wider" style={{ color: 'var(--status-warning)' }}>
                Missing / Unverified Information
              </div>
              <ul className="space-y-1">
                {evaluation.missingInformation.map((item) => (
                  <li key={item} className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    • {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>
            {evaluation.disclaimer}
          </div>
        </div>
      </div>
    </div>
  );
};
