import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Pause,
  Play,
  RotateCcw,
  Save,
  Snowflake,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { OpticalBenchCanvas } from '../components/optical/OpticalBenchCanvas';
import { AlgorithmSelector } from '../components/ui/AlgorithmSelector';
import { Button } from '../components/ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../components/ui/DecisionBadges';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { SectionHeader } from '../components/ui/SectionHeader';
import { EDUCATIONAL_SCENARIOS } from '../data/syntheticExperiments';
import { PlaybackSpeed, useWorkspace } from '../state/WorkspaceContext';
import {
  computeSimulationCoverageMetrics,
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  getAlgorithmDescriptor,
} from '../utils/simulationEngineSelector';

export const SimulationLabView: React.FC = () => {
  const {
    activeProject,
    activeExperiment,
    activeAlgorithmMode,
    setActiveAlgorithmMode,
    currentFrame,
    frameIndex,
    playbackState,
    playbackSpeed,
    setPlaybackSpeed,
    togglePlayPause,
    replaySimulation,
    resetPlayback,
    freezeAtFrame,
    freezeAtTime,
    selectScenario,
    updateActiveExperimentName,
    updateActiveProfile,
    saveExperimentSnapshot,
    setActiveNav,
  } = useWorkspace();

  const [savedFlag, setSavedFlag] = useState(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const isPlaying = playbackState === 'running' || playbackState === 'replay';
  const profile = activeExperiment.profile;
  const algoDesc = getAlgorithmDescriptor(activeAlgorithmMode);
  const currentEval = evaluateWithSimulationAlgorithm(
    currentFrame,
    activeProject,
    activeAlgorithmMode,
  );
  const coverageSummary = computeSimulationCoverageMetrics(
    activeExperiment.frames,
    activeProject,
    activeAlgorithmMode,
  );

  const handleSaveCopy = () => {
    saveExperimentSnapshot(true);
    setSavedFlag(true);
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setSavedFlag(false), 1800);
  };

  const clampNum = (val: number, min: number, max: number) =>
    Number.isNaN(val) ? min : Math.min(max, Math.max(min, val));

  return (
    <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
      {/* View Header */}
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
              Simulation Lab — Interactive Optical Simulator
            </h1>
            <ProvenanceTag provenance="simulated-input" />
          </div>
          <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Select an educational scenario or adjust synthetic parameters. Every control updates the SVG optical bench and Signal Timeline immediately.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <AlgorithmSelector
            value={activeAlgorithmMode}
            onChange={setActiveAlgorithmMode}
            id="simlab-algorithm-selector"
          />
          <Button size="sm" variant="default" onClick={handleSaveCopy}>
            {savedFlag ? <Check size={13} style={{ color: 'var(--status-nominal)' }} /> : <Save size={13} />}
            <span>{savedFlag ? 'Saved to Library' : 'Save Snapshot'}</span>
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setActiveNav('workspace');
            }}
          >
            <span>Open in Workspace</span>
            <ArrowRight size={13} />
          </Button>
        </div>
      </div>

      {/* Main Split Studio */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[376px_1fr] min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Left Parameter Controls */}
        <div
          className="overflow-y-auto"
          style={{
            backgroundColor: 'var(--surface-primary)',
            borderRight: '1px solid var(--border-subtle)',
          }}
        >
          <SectionHeader title="Educational Scenarios (5)" />
          <div className="p-3 space-y-1.5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
            {EDUCATIONAL_SCENARIOS.map((scen) => {
              const selected = profile.scenario === scen.id;
              return (
                <button
                  key={scen.id}
                  type="button"
                  onClick={() => selectScenario(scen.id)}
                  className="w-full text-left p-2 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: selected ? 'var(--surface-active)' : 'var(--surface-secondary)',
                    border: selected
                      ? '1px solid var(--accent-cyan-border)'
                      : '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {scen.label}
                    </span>
                    {selected && (
                      <span className="font-mono-tech text-[10px]" style={{ color: 'var(--accent-cyan)' }}>
                        ACTIVE
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                    {scen.shortDescription}
                  </p>
                </button>
              );
            })}
          </div>

          <SectionHeader title="Simulation Controls" />
          <div className="p-3 space-y-3.5 text-[12px]">
            {/* Experiment Name */}
            <div>
              <label htmlFor="sim-exp-name" className="block mb-1" style={{ color: 'var(--text-secondary)' }}>
                Experiment Name
              </label>
              <input
                id="sim-exp-name"
                type="text"
                value={activeExperiment.name}
                onChange={(e) => updateActiveExperimentName(e.target.value)}
                className="w-full h-7 px-2 text-[12px]"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {/* Relative Brightness (Slider + Numeric Input) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="sim-brightness-num" style={{ color: 'var(--text-secondary)' }}>
                  Relative Brightness (%)
                </label>
                <input
                  id="sim-brightness-num"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={profile.relativeBrightnessPct}
                  onChange={(e) =>
                    updateActiveProfile({
                      relativeBrightnessPct: clampNum(Number(e.target.value), 0, 100),
                    })
                  }
                  className="font-mono-tech w-16 h-6 px-1.5 text-right text-[11px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </div>
              <input
                aria-label="Relative brightness slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={profile.relativeBrightnessPct}
                onChange={(e) => updateActiveProfile({ relativeBrightnessPct: Number(e.target.value) })}
                className="w-full accent-[#61C8D5] cursor-pointer"
              />
            </div>

            {/* Synthetic Marker Position (Slider + Numeric Input) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="sim-marker-num" style={{ color: 'var(--text-secondary)' }}>
                  Synthetic Marker Position (µrad)
                </label>
                <input
                  id="sim-marker-num"
                  type="number"
                  min={-280}
                  max={280}
                  step={5}
                  value={profile.markerPositionUrad}
                  onChange={(e) =>
                    updateActiveProfile({
                      markerPositionUrad: clampNum(Number(e.target.value), -280, 280),
                    })
                  }
                  className="font-mono-tech w-16 h-6 px-1.5 text-right text-[11px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </div>
              <input
                aria-label="Synthetic marker position slider"
                type="range"
                min={-280}
                max={280}
                step={5}
                value={profile.markerPositionUrad}
                onChange={(e) => updateActiveProfile({ markerPositionUrad: Number(e.target.value) })}
                className="w-full accent-[#61C8D5] cursor-pointer"
              />
            </div>

            {/* Experiment Duration (Slider + Numeric Input) */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="sim-duration-num" style={{ color: 'var(--text-secondary)' }}>
                  Experiment Duration (s)
                </label>
                <input
                  id="sim-duration-num"
                  type="number"
                  min={10}
                  max={60}
                  step={2}
                  value={profile.durationSec}
                  onChange={(e) =>
                    updateActiveProfile({
                      durationSec: clampNum(Number(e.target.value), 10, 60),
                    })
                  }
                  className="font-mono-tech w-16 h-6 px-1.5 text-right text-[11px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </div>
              <input
                aria-label="Experiment duration slider"
                type="range"
                min={10}
                max={60}
                step={2}
                value={profile.durationSec}
                onChange={(e) => updateActiveProfile({ durationSec: Number(e.target.value) })}
                className="w-full accent-[#61C8D5] cursor-pointer"
              />
            </div>

            {/* Playback Speed */}
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="sim-speed-select" style={{ color: 'var(--text-secondary)' }}>
                Playback Speed
              </label>
              <select
                id="sim-speed-select"
                value={playbackSpeed}
                onChange={(e) => setPlaybackSpeed(Number(e.target.value) as PlaybackSpeed)}
                className="font-mono-tech h-7 px-2 text-[11px] cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                <option value={0.5}>0.5x</option>
                <option value={1}>1.0x</option>
                <option value={2}>2.0x</option>
                <option value={4}>4.0x</option>
              </select>
            </div>

            {/* Toggles: Observation Availability & Simulated Obstruction */}
            <div
              className="space-y-2.5 pt-2.5"
              style={{ borderTop: '1px solid var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Observation Availability
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Simulate receiver observation availability or dropout
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.observationAvailable}
                  onClick={() =>
                    updateActiveProfile({ observationAvailable: !profile.observationAvailable })
                  }
                  className="font-mono-tech h-7 px-2.5 text-[11px] font-medium cursor-pointer shrink-0"
                  style={{
                    borderRadius: '4px',
                    backgroundColor: profile.observationAvailable
                      ? 'var(--status-nominal-dim)'
                      : 'var(--status-error-dim)',
                    color: profile.observationAvailable
                      ? 'var(--status-nominal)'
                      : 'var(--status-error)',
                    border: profile.observationAvailable
                      ? '1px solid var(--status-nominal-border)'
                      : '1px solid var(--status-error-border)',
                  }}
                >
                  {profile.observationAvailable ? 'AVAILABLE' : 'MISSING'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    Simulated Obstruction
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Insert optical path occlusion shutter in channel plane
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.simulatedObstruction}
                  onClick={() =>
                    updateActiveProfile({ simulatedObstruction: !profile.simulatedObstruction })
                  }
                  className="font-mono-tech h-7 px-2.5 text-[11px] font-medium cursor-pointer shrink-0"
                  style={{
                    borderRadius: '4px',
                    backgroundColor: profile.simulatedObstruction
                      ? 'var(--status-error-dim)'
                      : 'var(--surface-secondary)',
                    color: profile.simulatedObstruction
                      ? 'var(--status-error)'
                      : 'var(--text-secondary)',
                    border: profile.simulatedObstruction
                      ? '1px solid var(--status-error-border)'
                      : '1px solid var(--border-subtle)',
                  }}
                >
                  {profile.simulatedObstruction ? 'OBSTRUCTED' : 'CLEAR'}
                </button>
              </div>
            </div>

            {/* Active Engine Decision & Coverage Strip */}
            <div
              className="p-2.5 space-y-1.5 text-[11px]"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {algoDesc.shortLabel}
                </span>
                <DecisionStateBadge state={currentEval.decisionState} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-secondary)' }}>Evidence</span>
                <EvidenceStateBadge state={currentEval.evidenceState} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-secondary)' }}>Trim Output</span>
                <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-primary)' }}>
                  {formatSafeTrimsLabel(currentEval)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--text-secondary)' }}>Run Coverage / Abstain</span>
                <span className="font-mono-tech text-[10.5px] tabular-nums" style={{ color: 'var(--accent-cyan)' }}>
                  {coverageSummary.coveragePct ?? 'N/A'}% cov · {coverageSummary.uncertaintyPct ?? 'N/A'}% unc
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Synchronized Optical Canvas & Signal Timeline */}
        <div className="flex flex-col min-h-0 overflow-hidden">
          <div className="flex-1 min-h-[260px] overflow-hidden">
            <OpticalBenchCanvas
              project={activeProject}
              frame={currentFrame}
              controlLoopEnabled={profile.controlLoopEnabled}
              headerLabel={`LIVE SIMULATOR · T = ${currentFrame.tSec.toFixed(1)} s`}
            />
          </div>

          <div
            className="h-60 shrink-0 flex flex-col px-4 py-2"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-3 text-[11px]">
                <span className="font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                  Synchronized Timeline
                </span>
                <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--accent-cyan)' }}>
                  — Marker (µrad)
                </span>
                <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--status-nominal)' }}>
                  — Brightness (%)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Button size="xs" variant="default" onClick={resetPlayback} aria-label="Reset simulation">
                  <RotateCcw size={11} />
                  <span>Reset</span>
                </Button>
                <Button
                  size="xs"
                  variant={isPlaying ? 'default' : 'primary'}
                  onClick={togglePlayPause}
                >
                  {isPlaying ? <Pause size={11} /> : <Play size={11} />}
                  <span>{isPlaying ? 'Pause' : 'Start / Resume'}</span>
                </Button>
                <Button size="xs" variant="default" onClick={replaySimulation}>
                  <span>Replay</span>
                </Button>
                <Button
                  size="xs"
                  variant={playbackState === 'frozen' ? 'primary' : 'default'}
                  onClick={() => freezeAtFrame(frameIndex)}
                >
                  <Snowflake size={11} />
                  <span>Freeze</span>
                </Button>
                <span className="font-mono-tech text-[11px] tabular-nums ml-1">
                  {currentFrame.tSec.toFixed(1)}s / {profile.durationSec.toFixed(0)}s
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={activeExperiment.frames}
                  onClick={(st) => {
                    if (st?.activeLabel !== undefined) {
                      const tVal = Number(st.activeLabel);
                      if (!Number.isNaN(tVal)) freezeAtTime(tVal);
                    }
                  }}
                  margin={{ top: 6, right: 14, left: 0, bottom: 2 }}
                >
                  <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="tSec"
                    tick={{ fill: '#76838F', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    stroke="#303941"
                    tickFormatter={(v: number) => `${v}s`}
                  />
                  <YAxis
                    yAxisId="left"
                    tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    stroke="#303941"
                    width={42}
                    unit="µ"
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tick={{ fill: '#72C6A1', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    stroke="#303941"
                    width={40}
                    unit="%"
                  />
                  <RechartsTooltip
                    cursor={{ stroke: '#61C8D5', strokeWidth: 1, strokeDasharray: '2 2' }}
                    contentStyle={{
                      backgroundColor: '#20272E',
                      border: '1px solid #414D58',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontFamily: 'IBM Plex Mono',
                    }}
                  />
                  <ReferenceLine yAxisId="left" x={currentFrame.tSec} stroke="#61C8D5" strokeWidth={1.5} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="markerObservationUrad"
                    name="Marker Obs (µrad)"
                    stroke="#61C8D5"
                    strokeWidth={1.75}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="relativeBrightnessPct"
                    name="Brightness (%)"
                    stroke="#72C6A1"
                    strokeWidth={1.5}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};
