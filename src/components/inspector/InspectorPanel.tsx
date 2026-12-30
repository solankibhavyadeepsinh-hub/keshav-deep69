import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  GitBranch,
  Play,
  SlidersHorizontal,
  Snowflake,
  X,
} from 'lucide-react';
import { EDUCATIONAL_SCENARIOS } from '../../data/syntheticExperiments';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  computeSimulationCoverageMetrics,
  evaluateHistoricalOrSelectedAlgorithm,
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  getAlgorithmDescriptor,
  LEGACY_V1_RULE_VERSION,
} from '../../utils/simulationEngineSelector';
import { Button } from '../ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../ui/DecisionBadges';
import { ProvenanceTag } from '../ui/ProvenanceTag';
import { SectionHeader } from '../ui/SectionHeader';

interface InspectorPanelProps {
  onCloseMobile?: () => void;
}

const EVIDENCE_GUIDE = [
  {
    state: 'Sufficient evidence' as const,
    text: 'All synthetic channels available, consistent, and above signal margin.',
  },
  {
    state: 'Limited evidence' as const,
    text: 'Signal margin is reduced or near detector floor; verify before acting.',
  },
  {
    state: 'Conflicting observations' as const,
    text: 'Cross-channel readings disagree (e.g., high brightness with low Rx power).',
  },
  {
    state: 'Insufficient data' as const,
    text: 'Observation stream missing or channel obstructed; no trim issued.',
  },
];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({ onCloseMobile }) => {
  const {
    activeProject,
    activeExperiment,
    activeAlgorithmMode,
    activeHistoricalRuleVersion,
    isLegacyHistoricalRun,
    currentFrame,
    inputHistoryWindow,
    playbackState,
    resumeSimulation,
    freezeAtTime,
    captureWhatIfSnapshot,
    setWhyModalOpen,
    setActiveNav,
  } = useWorkspace();

  const [showEvidenceGuide, setShowEvidenceGuide] = useState(false);

  const algoDesc = getAlgorithmDescriptor(activeAlgorithmMode);
  const decision = evaluateWithSimulationAlgorithm(
    currentFrame,
    activeProject,
    activeAlgorithmMode,
  );
  const runSummary = computeSimulationCoverageMetrics(
    activeExperiment.frames,
    activeProject,
    activeAlgorithmMode,
  );
  const historicalDecision = isLegacyHistoricalRun
    ? evaluateHistoricalOrSelectedAlgorithm(
        currentFrame,
        activeProject,
        activeHistoricalRuleVersion,
      )
    : null;

  const scenarioLabel =
    EDUCATIONAL_SCENARIOS.find((s) => s.id === activeExperiment.profile.scenario)?.label ??
    activeExperiment.profile.scenario;

  const isFrozenOrPaused = playbackState === 'frozen' || playbackState === 'paused';

  const recAccent =
    decision.decisionState === 'NO DATA'
      ? 'var(--status-error)'
      : decision.decisionState === 'INSPECT' || decision.decisionState === 'VERIFY'
        ? 'var(--status-warning)'
        : decision.decisionState === 'CORRECTION SUGGESTED'
          ? 'var(--accent-cyan)'
          : 'var(--status-nominal)';

  const availabilityText = !currentFrame.observationAvailable
    ? 'UNAVAILABLE'
    : currentFrame.obstructionActive
      ? 'OBSTRUCTED'
      : 'AVAILABLE';

  const availabilityColor =
    availabilityText === 'AVAILABLE' ? 'var(--status-nominal)' : 'var(--status-error)';

  return (
    <aside
      aria-label="Experiment Inspector"
      className="flex flex-col h-full overflow-y-auto select-text"
      style={{
        backgroundColor: 'var(--surface-primary)',
        borderLeft: '1px solid var(--border-subtle)',
      }}
    >
      {/* Inspector Title Strip */}
      <div
        className="flex items-center justify-between px-3 py-2 shrink-0"
        style={{
          borderBottom: '1px solid var(--border-subtle)',
          backgroundColor: 'var(--surface-primary)',
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="text-[11px] font-semibold uppercase tracking-widest"
            style={{ color: 'var(--text-primary)' }}
          >
            Inspector
          </span>
          <span
            className="font-mono-tech text-[10px] tabular-nums px-1.5 py-0.5"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              color: 'var(--accent-cyan)',
            }}
          >
            T = {currentFrame.tSec.toFixed(1)} s
          </span>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close inspector"
            className="p-1 cursor-pointer lg:hidden"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        )}
      </div>

      {/* 1. Freeze & Inspect Snapshot */}
      <section style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <SectionHeader
          title={isFrozenOrPaused ? 'Freeze & Inspect Snapshot' : 'Live Simulation State'}
          rightSlot={
            isFrozenOrPaused ? (
              <Button
                size="xs"
                variant="primary"
                onClick={resumeSimulation}
                aria-label="Resume playback without losing state"
              >
                <Play size={10} />
                <span>Resume</span>
              </Button>
            ) : (
              <span className="inline-flex items-center gap-1 font-mono-tech text-[10px]" style={{ color: 'var(--status-nominal)' }}>
                LIVE
              </span>
            )
          }
        />
        <dl className="px-3 py-2 grid grid-cols-[1fr_auto] gap-y-1 gap-x-2 text-[11px]">
          <dt style={{ color: 'var(--text-secondary)' }}>Experiment ID</dt>
          <dd className="font-mono-tech text-right" style={{ color: 'var(--accent-cyan)' }}>
            {activeExperiment.id}
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Selected Timestamp</dt>
          <dd className="font-mono-tech text-right tabular-nums inline-flex items-center gap-1">
            {playbackState === 'frozen' && <Snowflake size={10} style={{ color: 'var(--accent-cyan)' }} />}
            {currentFrame.tSec.toFixed(1)} s / {activeExperiment.profile.durationSec.toFixed(0)} s
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Current Scenario</dt>
          <dd className="font-mono-tech text-right truncate max-w-[165px]" style={{ color: 'var(--text-primary)' }}>
            {scenarioLabel}
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Synthetic Brightness</dt>
          <dd
            className="font-mono-tech text-right tabular-nums"
            style={{
              color:
                currentFrame.relativeBrightnessPct !== null
                  ? 'var(--text-primary)'
                  : 'var(--status-error)',
            }}
          >
            {currentFrame.relativeBrightnessPct !== null
              ? `${currentFrame.relativeBrightnessPct.toFixed(1)}%`
              : 'UNAVAILABLE'}
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Marker Observation</dt>
          <dd
            className="font-mono-tech text-right tabular-nums"
            style={{
              color:
                currentFrame.markerObservationUrad !== null
                  ? 'var(--text-primary)'
                  : 'var(--status-error)',
            }}
          >
            {currentFrame.markerObservationUrad !== null
              ? `${currentFrame.markerObservationUrad >= 0 ? '+' : ''}${currentFrame.markerObservationUrad.toFixed(1)} µrad`
              : 'UNAVAILABLE'}
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Data Availability</dt>
          <dd className="font-mono-tech text-right font-medium" style={{ color: availabilityColor }}>
            {availabilityText}
          </dd>
        </dl>

        {/* Compact Input History Trail */}
        <div className="px-3 pb-2">
          <div className="text-[10px] font-mono-tech uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
            Recent Input History
          </div>
          <div
            className="overflow-hidden text-[10px] font-mono-tech tabular-nums"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            {inputHistoryWindow.map((h) => {
              const active = h.tSec === currentFrame.tSec;
              return (
                <button
                  key={h.tSec}
                  type="button"
                  onClick={() => freezeAtTime(h.tSec)}
                  className="w-full flex items-center justify-between px-2 py-0.5 text-left cursor-pointer hover:bg-[#252D35]"
                  style={{
                    backgroundColor: active ? 'var(--surface-active)' : 'transparent',
                    color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                  }}
                >
                  <span>{h.tSec.toFixed(1)}s</span>
                  <span>
                    {h.relativeBrightnessPct !== null ? `${h.relativeBrightnessPct.toFixed(0)}%` : 'N/A'}
                  </span>
                  <span>
                    {h.markerObservationUrad !== null
                      ? `${h.markerObservationUrad >= 0 ? '+' : ''}${h.markerObservationUrad.toFixed(0)} µrad`
                      : 'N/A'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Why This Action? — Contextual Explanation Panel */}
      <section style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <SectionHeader
          title="Why This Action?"
          rightSlot={<DecisionStateBadge state={decision.decisionState} />}
        />
        <div className="px-3 py-2 space-y-2">
          <div
            className="px-2.5 py-1.5"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderLeft: `3px solid ${recAccent}`,
              borderRadius: '4px',
            }}
          >
            <div className="text-[12px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
              {decision.recommendationTitle}
            </div>
            <p className="text-[11px] leading-snug mt-1" style={{ color: 'var(--text-secondary)' }}>
              {decision.reason}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
            <div
              className="px-2 py-1"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div style={{ color: 'var(--text-muted)' }}>Data Validity</div>
              <div className="font-mono-tech font-medium mt-0.5 truncate" style={{ color: 'var(--text-primary)' }}>
                {decision.dataValidity}
              </div>
            </div>
            <div
              className="px-2 py-1"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div style={{ color: 'var(--text-muted)' }}>Timestamp</div>
              <div className="font-mono-tech font-medium mt-0.5 tabular-nums" style={{ color: 'var(--accent-cyan)' }}>
                T = {decision.timestampSec.toFixed(1)} s
              </div>
            </div>
          </div>

          <div
            className="px-2 py-1.5 text-[10.5px] space-y-1"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-muted)' }}>
                {isLegacyHistoricalRun ? 'Active Re-evaluation' : 'Simulated Algorithm'}
              </span>
              <span className="font-mono-tech font-medium" style={{ color: 'var(--accent-cyan)' }}>
                {algoDesc.shortLabel}
              </span>
            </div>
            {isLegacyHistoricalRun && historicalDecision && (
              <div
                className="flex items-center justify-between gap-2 py-0.5 px-1.5"
                style={{
                  backgroundColor: 'var(--status-warning-dim)',
                  border: '1px solid var(--status-warning-border)',
                  borderRadius: '3px',
                }}
              >
                <span style={{ color: 'var(--status-warning)' }}>
                  Historical ({LEGACY_V1_RULE_VERSION})
                </span>
                <span className="font-mono-tech font-medium" style={{ color: 'var(--text-primary)' }}>
                  {historicalDecision.decisionState}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span style={{ color: 'var(--text-muted)' }}>Advisory Trim Output</span>
              <span
                className="font-mono-tech font-medium text-right"
                style={{
                  color:
                    decision.decisionState === 'CORRECTION SUGGESTED'
                      ? 'var(--accent-cyan)'
                      : decision.decisionState === 'HOLD'
                        ? 'var(--status-nominal)'
                        : 'var(--status-warning)',
                }}
              >
                {formatSafeTrimsLabel(decision)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1" style={{ borderTop: '1px solid var(--border-muted)' }}>
              <span style={{ color: 'var(--text-muted)' }}>Run Coverage / Uncertainty</span>
              <span className="font-mono-tech tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {runSummary.coveragePct !== null ? `${runSummary.coveragePct.toFixed(1)}%` : 'N/A'} cov ·{' '}
                {runSummary.uncertaintyPct !== null ? `${runSummary.uncertaintyPct.toFixed(1)}%` : 'N/A'} abst
              </span>
            </div>
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="text-[10px] font-mono-tech uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Supporting Observations
            </div>
            <ul className="space-y-0.5 pl-3 list-disc" style={{ color: 'var(--text-secondary)' }}>
              {decision.supportingObservations.slice(0, 3).map((item) => (
                <li key={item} className="leading-snug">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="text-[10px] font-mono-tech uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Missing Information
            </div>
            <ul className="space-y-0.5 pl-3 list-disc" style={{ color: 'var(--text-muted)' }}>
              {decision.missingInformation.slice(0, 2).map((item) => (
                <li key={item} className="leading-snug">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <Button
              size="sm"
              variant="primary"
              className="justify-between"
              onClick={() => setWhyModalOpen(true)}
            >
              <span>Full Trace</span>
              <ChevronRight size={12} strokeWidth={1.75} />
            </Button>
            <Button
              size="sm"
              variant="default"
              className="justify-center"
              onClick={captureWhatIfSnapshot}
              title="Pause, capture snapshot, and test single-observation What-If changes"
            >
              <GitBranch size={12} strokeWidth={1.75} />
              <span>What-If</span>
            </Button>
          </div>
        </div>
      </section>

      {/* 3. Evidence Inspector */}
      <section style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <SectionHeader
          title="Evidence Inspector"
          rightSlot={<EvidenceStateBadge state={decision.evidenceState} />}
        />
        <div className="px-3 py-2 space-y-1.5">
          <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
            {decision.evidenceExplanation}
          </p>
          <button
            type="button"
            onClick={() => setShowEvidenceGuide((v) => !v)}
            className="inline-flex items-center gap-1 text-[10.5px] font-mono-tech cursor-pointer hover:underline"
            style={{ color: 'var(--accent-cyan)' }}
          >
            <span>{showEvidenceGuide ? 'Hide evidence definitions' : 'View 4 qualitative states'}</span>
            {showEvidenceGuide ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </button>

          {showEvidenceGuide && (
            <div
              className="p-2 space-y-1.5 text-[10.5px]"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              {EVIDENCE_GUIDE.map((item) => (
                <div key={item.state}>
                  <span className="font-mono-tech font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.state}:
                  </span>{' '}
                  <span style={{ color: 'var(--text-secondary)' }}>{item.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Optical Parameters */}
      <section>
        <SectionHeader
          title="Optical Parameters"
          rightSlot={
            <div className="flex items-center gap-1">
              <ProvenanceTag provenance="simulated-input" compact />
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setActiveNav('simulation-lab')}
                aria-label="Edit parameters in Simulation Lab"
              >
                <SlidersHorizontal size={11} strokeWidth={1.75} />
              </Button>
            </div>
          }
        />
        <dl className="px-3 py-2 grid grid-cols-2 gap-y-1 gap-x-2 text-[11px]">
          <dt style={{ color: 'var(--text-secondary)' }}>Project / Span</dt>
          <dd className="font-mono-tech text-right" style={{ color: 'var(--text-primary)' }}>
            {activeProject.code} · {activeProject.linkSpanKm} km
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Target Marker</dt>
          <dd className="font-mono-tech text-right tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {currentFrame.expectedMarkerUrad >= 0 ? '+' : ''}
            {currentFrame.expectedMarkerUrad.toFixed(0)} µrad
          </dd>

          <dt style={{ color: 'var(--text-secondary)' }}>Est. Rx Power</dt>
          <dd className="font-mono-tech text-right tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {currentFrame.rxPowerDbm.toFixed(2)} dBm
          </dd>
        </dl>
      </section>
    </aside>
  );
};
