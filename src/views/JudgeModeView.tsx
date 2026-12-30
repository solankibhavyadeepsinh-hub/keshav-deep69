import React, { useMemo, useState } from 'react';
import { CheckCircle2, Eye, RefreshCw, ShieldCheck } from 'lucide-react';
import { OpticalBenchCanvas } from '../components/optical/OpticalBenchCanvas';
import { Button } from '../components/ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../components/ui/DecisionBadges';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { SectionHeader } from '../components/ui/SectionHeader';
import {
  EDUCATIONAL_SCENARIOS,
  generateSyntheticTelemetry,
} from '../data/syntheticExperiments';
import { useWorkspace } from '../state/WorkspaceContext';
import { OpticalProject, ScenarioType } from '../types/optialign';
import {
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  getAlgorithmDescriptor,
} from '../utils/simulationEngineSelector';

interface BlindChallenge {
  challengeNumber: number;
  hiddenScenarioId: ScenarioType;
  sampleTimestampSec: number;
}

const SAMPLE_TIMESTAMPS: Record<ScenarioType, number> = {
  'stable-observation': 10.0,
  'reduced-brightness': 12.0,
  'marker-displacement': 7.2,
  'temporary-obstruction': 8.4,
  'missing-observation': 10.4,
};

function pickRandomScenario(exclude?: ScenarioType): BlindChallenge {
  const pool = EDUCATIONAL_SCENARIOS.filter((s) => s.id !== exclude);
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? EDUCATIONAL_SCENARIOS[0];
  return {
    challengeNumber: Math.floor(100 + Math.random() * 899),
    hiddenScenarioId: chosen.id,
    sampleTimestampSec: SAMPLE_TIMESTAMPS[chosen.id],
  };
}

export const JudgeModeView: React.FC = () => {
  const { activeProject, activeAlgorithmMode } = useWorkspace();
  const algoDesc = getAlgorithmDescriptor(activeAlgorithmMode);

  const [challenge, setChallenge] = useState<BlindChallenge>(() => pickRandomScenario());
  const [selectedGuess, setSelectedGuess] = useState<ScenarioType | null>(null);
  const [revealed, setRevealed] = useState(false);

  const hiddenScenario = useMemo(
    () =>
      EDUCATIONAL_SCENARIOS.find((s) => s.id === challenge.hiddenScenarioId) ??
      EDUCATIONAL_SCENARIOS[0],
    [challenge.hiddenScenarioId],
  );

  // Generate synthetic observations, then pass ONLY the blind TelemetryFrame (no scenario label)
  // to both the canvas and evaluateDecision(frame, project).
  const blindFrame = useMemo(() => {
    const project: OpticalProject = activeProject;
    const { frames } = generateSyntheticTelemetry(hiddenScenario.defaults, project);
    return (
      frames.find((f) => f.tSec >= challenge.sampleTimestampSec) ??
      frames[Math.floor(frames.length / 2)]
    );
  }, [activeProject, challenge.sampleTimestampSec, hiddenScenario.defaults]);

  // Decision logic receives ONLY blindFrame + activeProject (never hiddenScenario)
  const blindDecision = useMemo(
    () => evaluateWithSimulationAlgorithm(blindFrame, activeProject, activeAlgorithmMode),
    [activeAlgorithmMode, activeProject, blindFrame],
  );

  const handleTryAgain = () => {
    setChallenge((prev) => pickRandomScenario(prev.hiddenScenarioId));
    setSelectedGuess(null);
    setRevealed(false);
  };

  const isCorrect = selectedGuess === challenge.hiddenScenarioId;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
      {/* Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Interactive Judge Mode — Blind Scenario Challenge
            </h1>
            <ProvenanceTag provenance="simulated-input" />
            <span
              className="font-mono-tech text-[10px] px-1.5 py-0.5"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
                color: 'var(--accent-cyan)',
              }}
            >
              CASE #{challenge.challengeNumber}
            </span>
          </div>
          <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Inspect the synthetic observations with the scenario name hidden, select your interpretation, then reveal the explanation.
          </p>
        </div>

        <Button size="sm" variant="default" onClick={handleTryAgain}>
          <RefreshCw size={13} />
          <span>Try Again (New Scenario)</span>
        </Button>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_400px] min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Left: Blind Optical Bench Visualization */}
        <div className="flex flex-col min-h-[280px] overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            <OpticalBenchCanvas
              project={activeProject}
              frame={blindFrame}
              controlLoopEnabled={true}
              headerLabel={
                revealed
                  ? `REVEALED SCENARIO: ${hiddenScenario.label.toUpperCase()}`
                  : `BLIND OBSERVATION · SCENARIO LABEL HIDDEN`
              }
            />
          </div>
        </div>

        {/* Right: Synthetic Observations + Reviewer Choice + Reveal */}
        <aside
          className="overflow-y-auto flex flex-col"
          style={{
            backgroundColor: 'var(--surface-primary)',
            borderLeft: '1px solid var(--border-subtle)',
          }}
        >
          <SectionHeader
            title="Observed Synthetic Telemetry"
            rightSlot={
              <span className="font-mono-tech text-[10px]" style={{ color: 'var(--accent-cyan)' }}>
                T = {blindFrame.tSec.toFixed(1)} s
              </span>
            }
          />
          <dl
            className="px-4 py-3 grid grid-cols-[1fr_auto] gap-y-1.5 gap-x-3 text-[12px]"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <dt style={{ color: 'var(--text-secondary)' }}>Relative Brightness</dt>
            <dd className="font-mono-tech tabular-nums">
              {blindFrame.relativeBrightnessPct !== null
                ? `${blindFrame.relativeBrightnessPct.toFixed(1)}%`
                : 'UNAVAILABLE'}
            </dd>

            <dt style={{ color: 'var(--text-secondary)' }}>Marker Observation</dt>
            <dd className="font-mono-tech tabular-nums">
              {blindFrame.markerObservationUrad !== null
                ? `${blindFrame.markerObservationUrad >= 0 ? '+' : ''}${blindFrame.markerObservationUrad.toFixed(1)} µrad`
                : 'UNAVAILABLE'}
            </dd>

            <dt style={{ color: 'var(--text-secondary)' }}>Observation Availability</dt>
            <dd className="font-mono-tech">
              {blindFrame.observationAvailable ? 'AVAILABLE' : 'MISSING'}
            </dd>

            <dt style={{ color: 'var(--text-secondary)' }}>Channel Obstruction</dt>
            <dd className="font-mono-tech">
              {blindFrame.obstructionActive ? 'OCCLUDED' : 'CLEAR'}
            </dd>

            <dt style={{ color: 'var(--text-secondary)' }}>Est. Rx Power (Synthetic)</dt>
            <dd className="font-mono-tech tabular-nums">{blindFrame.rxPowerDbm.toFixed(2)} dBm</dd>
          </dl>

          <SectionHeader title="Select Your Interpretation" />
          <div className="p-4 space-y-2" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
            {EDUCATIONAL_SCENARIOS.map((opt) => {
              const selected = selectedGuess === opt.id;
              const isTrueOption = revealed && opt.id === challenge.hiddenScenarioId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={revealed}
                  onClick={() => setSelectedGuess(opt.id)}
                  className="w-full text-left px-3 py-2 cursor-pointer transition-colors disabled:cursor-default"
                  style={{
                    borderRadius: '4px',
                    backgroundColor: isTrueOption
                      ? 'var(--status-nominal-dim)'
                      : selected
                        ? 'var(--surface-active)'
                        : 'var(--surface-secondary)',
                    border: isTrueOption
                      ? '1px solid var(--status-nominal-border)'
                      : selected
                        ? '1px solid var(--accent-cyan-border)'
                        : '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {opt.label}
                    </span>
                    {isTrueOption && (
                      <span className="font-mono-tech text-[10px]" style={{ color: 'var(--status-nominal)' }}>
                        ACTUAL SCENARIO
                      </span>
                    )}
                  </div>
                </button>
              );
            })}

            <div className="pt-2 flex items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                className="flex-1 justify-center"
                disabled={!selectedGuess || revealed}
                onClick={() => setRevealed(true)}
              >
                <Eye size={13} />
                <span>Reveal Scenario &amp; Explanation</span>
              </Button>
            </div>
          </div>

          {revealed && (
            <div className="p-4 space-y-3">
              <div
                className="p-3 space-y-1.5"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: `1px solid ${isCorrect ? 'var(--status-nominal-border)' : 'var(--status-warning-border)'}`,
                  borderRadius: '4px',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-[12px] font-semibold"
                    style={{ color: isCorrect ? 'var(--status-nominal)' : 'var(--status-warning)' }}
                  >
                    <CheckCircle2 size={14} />
                    {isCorrect ? 'Interpretation Matched' : `Actual: ${hiddenScenario.label}`}
                  </span>
                </div>
                <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {hiddenScenario.shortDescription}
                </p>
              </div>

              <div
                className="p-3 space-y-2"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-wider">
                    <ShieldCheck size={12} style={{ color: 'var(--accent-cyan)' }} />
                    Label-Blind Engine ({algoDesc.id.toUpperCase()})
                  </span>
                  <DecisionStateBadge state={blindDecision.decisionState} />
                </div>
                <div className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {blindDecision.recommendationTitle}
                </div>
                <div className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                  Trims: {formatSafeTrimsLabel(blindDecision)} · {algoDesc.ruleVersion}
                </div>
                <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {blindDecision.reason}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                    Evidence State:
                  </span>
                  <EvidenceStateBadge state={blindDecision.evidenceState} />
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
