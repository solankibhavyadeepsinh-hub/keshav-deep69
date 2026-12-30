import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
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
import { PlaybackSpeed, useWorkspace } from '../../state/WorkspaceContext';
import { OpticalProject, TelemetryFrame } from '../../types/optialign';
import {
  buildDecisionHistoryForRule,
  buildDecisionHistoryWithAlgorithm,
  computeSimulationCoverageMetrics,
  evaluateWithSimulationAlgorithm,
  LEGACY_V1_RULE_VERSION,
  type SimulationAlgorithmMode,
} from '../../utils/simulationEngineSelector';
import { Button } from '../ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../ui/DecisionBadges';
import { ProvenanceTag } from '../ui/ProvenanceTag';

type AnalysisTab = 'timeline' | 'decisions' | 'events' | 'observations';

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: TelemetryFrame }>;
  project: OpticalProject;
  algorithmMode: SimulationAlgorithmMode;
}

const CustomChartTooltip: React.FC<ChartTooltipProps> = ({
  active,
  payload,
  project,
  algorithmMode,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const f = payload[0].payload;
  const evalRes = evaluateWithSimulationAlgorithm(f, project, algorithmMode);

  return (
    <div
      className="px-2.5 py-2 text-[11px] font-mono-tech space-y-1 max-w-[260px]"
      style={{
        backgroundColor: 'var(--surface-elevated)',
        border: '1px solid var(--border-strong)',
        borderRadius: '4px',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      <div
        className="flex items-center justify-between gap-4 pb-1"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <span style={{ color: 'var(--accent-cyan)' }}>T = {f.tSec.toFixed(1)} s</span>
        <span style={{ color: 'var(--text-primary)' }}>{evalRes.decisionState}</span>
      </div>
      <div className="flex justify-between gap-4">
        <span style={{ color: 'var(--text-secondary)' }}>Rel. Brightness:</span>
        <span
          className="tabular-nums"
          style={{ color: f.relativeBrightnessPct !== null ? 'var(--status-nominal)' : 'var(--status-error)' }}
        >
          {f.relativeBrightnessPct !== null ? `${f.relativeBrightnessPct.toFixed(1)}%` : 'UNAVAILABLE'}
        </span>
      </div>
      <div className="flex justify-between gap-4">
        <span style={{ color: 'var(--text-secondary)' }}>Marker Obs:</span>
        <span
          className="tabular-nums"
          style={{ color: f.markerObservationUrad !== null ? 'var(--accent-cyan)' : 'var(--status-error)' }}
        >
          {f.markerObservationUrad !== null
            ? `${f.markerObservationUrad >= 0 ? '+' : ''}${f.markerObservationUrad.toFixed(1)} µrad`
            : 'UNAVAILABLE'}
        </span>
      </div>
      <div className="flex justify-between gap-4">
        <span style={{ color: 'var(--text-secondary)' }}>Evidence:</span>
        <span style={{ color: 'var(--text-primary)' }}>{evalRes.evidenceState}</span>
      </div>
      <div className="text-[10px] pt-0.5" style={{ color: 'var(--text-muted)' }}>
        Click chart to Freeze &amp; Inspect
      </div>
    </div>
  );
};

export const BottomAnalysisPanel: React.FC = () => {
  const {
    activeProject,
    activeExperiment,
    activeAlgorithmMode,
    activeHistoricalRuleVersion,
    isLegacyHistoricalRun,
    updateActiveExperimentNotes,
    currentFrame,
    frameIndex,
    playbackState,
    playbackSpeed,
    setPlaybackSpeed,
    togglePlayPause,
    replaySimulation,
    replayFromTime,
    freezeAtFrame,
    freezeAtTime,
    stepFrame,
    resetPlayback,
    preferences,
    updatePreferences,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<AnalysisTab>('timeline');
  const [compareTimestamps, setCompareTimestamps] = useState<{ a: number; b: number }>({
    a: 0,
    b: 6.0,
  });
  const resizingRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const collapsed = preferences.bottomPanelCollapsed;
  const panelHeight = preferences.bottomPanelHeight;
  const durationSec = activeExperiment.profile.durationSec;

  const decisionHistory = useMemo(
    () =>
      buildDecisionHistoryWithAlgorithm(
        activeExperiment.frames,
        activeProject,
        activeAlgorithmMode,
      ),
    [activeAlgorithmMode, activeExperiment.frames, activeProject],
  );
  const historicalDecisions = useMemo(
    () =>
      isLegacyHistoricalRun
        ? buildDecisionHistoryForRule(
            activeExperiment.frames,
            activeProject,
            activeHistoricalRuleVersion,
          )
        : [],
    [activeExperiment.frames, activeHistoricalRuleVersion, activeProject, isLegacyHistoricalRun],
  );
  const coverageSummary = useMemo(
    () =>
      computeSimulationCoverageMetrics(
        activeExperiment.frames,
        activeProject,
        activeAlgorithmMode,
      ),
    [activeAlgorithmMode, activeExperiment.frames, activeProject],
  );

  const compareFrameA = useMemo(
    () =>
      activeExperiment.frames.find((f) => f.tSec >= compareTimestamps.a) ??
      activeExperiment.frames[0],
    [activeExperiment.frames, compareTimestamps.a],
  );
  const compareFrameB = useMemo(
    () =>
      activeExperiment.frames.find((f) => f.tSec >= compareTimestamps.b) ??
      activeExperiment.frames[activeExperiment.frames.length - 1],
    [activeExperiment.frames, compareTimestamps.b],
  );
  const evalA = useMemo(
    () => evaluateWithSimulationAlgorithm(compareFrameA, activeProject, activeAlgorithmMode),
    [activeAlgorithmMode, compareFrameA, activeProject],
  );
  const evalB = useMemo(
    () => evaluateWithSimulationAlgorithm(compareFrameB, activeProject, activeAlgorithmMode),
    [activeAlgorithmMode, compareFrameB, activeProject],
  );

  const handleResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    resizingRef.current = { startY: e.clientY, startHeight: panelHeight };
    const onMove = (ev: PointerEvent) => {
      if (!resizingRef.current) return;
      const dy = resizingRef.current.startY - ev.clientY;
      const next = Math.max(170, Math.min(440, resizingRef.current.startHeight + dy));
      updatePreferences({ bottomPanelHeight: next, bottomPanelCollapsed: false });
    };
    const onUp = () => {
      resizingRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleChartClick = (state: { activeLabel?: string | number } | null) => {
    if (!state || state.activeLabel === undefined) return;
    const tVal = Number(state.activeLabel);
    if (!Number.isNaN(tVal)) {
      freezeAtTime(tVal);
    }
  };

  const isPlaying = playbackState === 'running' || playbackState === 'replay';
  const annotationEvents = activeExperiment.events.filter((e) => e.tSec > 0);

  return (
    <section
      aria-label="Signal Analysis and Playback Panel"
      className="flex flex-col shrink-0 select-none"
      style={{
        height: collapsed ? '38px' : `${panelHeight}px`,
        backgroundColor: 'var(--surface-primary)',
        borderTop: '1px solid var(--border-subtle)',
      }}
    >
      {/* Drag Resize Handle */}
      {!collapsed && (
        <div
          onPointerDown={handleResizeStart}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom analysis panel"
          className="h-1.5 w-full cursor-ns-resize hover:bg-[#303941]/70 transition-colors"
        />
      )}

      {/* Playback & Tab Header Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 shrink-0"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderBottom: collapsed ? 'none' : '1px solid var(--border-subtle)',
        }}
      >
        {/* Left: Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Analysis tabs">
          {(
            [
              { id: 'timeline', label: 'Signal Timeline' },
              { id: 'decisions', label: `Decision History (${decisionHistory.length})` },
              { id: 'events', label: `Event Log (${activeExperiment.events.length})` },
              { id: 'observations', label: 'Observations' },
            ] as { id: AnalysisTab; label: string }[]
          ).map((tab) => {
            const active = activeTab === tab.id && !collapsed;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (collapsed) updatePreferences({ bottomPanelCollapsed: false });
                }}
                className="h-6 px-2.5 text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap"
                style={{
                  borderRadius: '4px',
                  backgroundColor: active ? 'var(--surface-elevated)' : 'transparent',
                  color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                  border: active ? '1px solid var(--border-subtle)' : '1px solid transparent',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Center/Right: Playback Controls + Collapse */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1">
            <Button
              size="xs"
              variant="default"
              onClick={resetPlayback}
              aria-label="Reset to t=0"
              title="Reset to 0.0 s"
            >
              <RotateCcw size={11} strokeWidth={1.75} />
            </Button>
            <Button
              size="xs"
              variant="default"
              onClick={() => stepFrame(-1)}
              aria-label="Step backward 0.2s"
              title="Step -0.2 s (Left arrow)"
            >
              <SkipBack size={11} strokeWidth={1.75} />
            </Button>
            <Button
              size="xs"
              variant={isPlaying ? 'default' : 'primary'}
              onClick={togglePlayPause}
              aria-label={isPlaying ? 'Pause simulation' : 'Start or resume simulation'}
            >
              {isPlaying ? (
                <>
                  <Pause size={11} strokeWidth={1.75} />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play size={11} strokeWidth={1.75} />
                  <span>{frameIndex > 0 && frameIndex < activeExperiment.frames.length - 1 ? 'Resume' : 'Start'}</span>
                </>
              )}
            </Button>
            <Button
              size="xs"
              variant="default"
              onClick={() => stepFrame(1)}
              aria-label="Step forward 0.2s"
              title="Step +0.2 s (Right arrow)"
            >
              <SkipForward size={11} strokeWidth={1.75} />
            </Button>
            <Button
              size="xs"
              variant={playbackState === 'frozen' ? 'primary' : 'default'}
              active={playbackState === 'frozen'}
              onClick={() => freezeAtFrame(frameIndex)}
              aria-label="Freeze and inspect current frame"
              title="Freeze and Inspect current timestamp"
            >
              <Snowflake size={11} strokeWidth={1.75} />
              <span className="hidden sm:inline">Freeze</span>
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={replaySimulation}
              aria-label="Replay from t=0"
              title="Replay simulation from t=0.0 s"
              className="hidden sm:inline-flex"
            >
              <span>Replay</span>
            </Button>
          </div>

          {/* Scrub Slider */}
          <div className="hidden md:flex items-center gap-2 px-1">
            <input
              type="range"
              min={0}
              max={activeExperiment.frames.length - 1}
              value={frameIndex}
              onChange={(e) => freezeAtFrame(Number(e.target.value))}
              aria-label="Scrub synthetic timeline timestamp"
              className="w-28 lg:w-40 accent-[#61C8D5] cursor-pointer"
            />
            <span
              className="font-mono-tech text-[11px] tabular-nums w-[104px] text-right"
              style={{ color: 'var(--text-primary)' }}
            >
              {currentFrame.tSec.toFixed(1)}s / {durationSec.toFixed(1)}s
            </span>
          </div>

          {/* Speed Selector */}
          <select
            aria-label="Playback speed"
            value={playbackSpeed}
            onChange={(e) => setPlaybackSpeed(Number(e.target.value) as PlaybackSpeed)}
            className="hidden sm:inline-block font-mono-tech h-6 px-1.5 text-[10px] shrink-0 cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              color: 'var(--text-secondary)',
            }}
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1.0x</option>
            <option value={2}>2.0x</option>
            <option value={4}>4.0x</option>
          </select>

          <Button
            size="xs"
            variant="ghost"
            onClick={() => updatePreferences({ bottomPanelCollapsed: !collapsed })}
            aria-label={collapsed ? 'Expand analysis panel' : 'Collapse analysis panel'}
          >
            {collapsed ? (
              <ChevronUp size={13} strokeWidth={1.75} />
            ) : (
              <ChevronDown size={13} strokeWidth={1.75} />
            )}
          </Button>
        </div>
      </div>

      {/* Body Content */}
      {!collapsed && (
        <div className="flex-1 min-h-0 overflow-hidden">
          {activeTab === 'timeline' && (
            <div className="w-full h-full flex flex-col px-3 py-2">
              <div className="flex items-center justify-between gap-2 mb-1 text-[10.5px]">
                <div className="flex items-center gap-3 font-mono-tech flex-wrap">
                  <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--accent-cyan)' }}>
                    <span className="w-2.5 h-[2px]" style={{ backgroundColor: '#61C8D5' }} />
                    Marker Obs (µrad)
                  </span>
                  <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--status-nominal)' }}>
                    <span className="w-2.5 h-[2px]" style={{ backgroundColor: '#72C6A1' }} />
                    Relative Brightness (%)
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1.5" style={{ color: 'var(--status-warning)' }}>
                    <span className="w-2.5 h-[1px] border-t border-dashed border-[#E3AF64]" />
                    Event Markers ({annotationEvents.length})
                  </span>
                </div>
                <span className="hidden sm:inline text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Click chart to Freeze &amp; Inspect timestamp
                </span>
              </div>

              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={activeExperiment.frames}
                    onClick={handleChartClick}
                    margin={{ top: 6, right: 16, left: 0, bottom: 2 }}
                  >
                    <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="tSec"
                      type="number"
                      domain={[0, durationSec]}
                      ticks={Array.from({ length: Math.floor(durationSec / 5) + 1 }, (_, i) => i * 5)}
                      tick={{ fill: '#76838F', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      tickFormatter={(v: number) => `${v}s`}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      width={46}
                      unit="µ"
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[0, 100]}
                      tick={{ fill: '#72C6A1', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      width={42}
                      unit="%"
                    />
                    <RechartsTooltip
                      cursor={{ stroke: '#61C8D5', strokeWidth: 1, strokeDasharray: '2 2' }}
                      content={
                        <CustomChartTooltip
                          project={activeProject}
                          algorithmMode={activeAlgorithmMode}
                        />
                      }
                    />
                    {annotationEvents.map((evt) => (
                      <ReferenceLine
                        key={evt.id}
                        yAxisId="left"
                        x={evt.tSec}
                        stroke={
                          evt.severity === 'error'
                            ? '#E07878'
                            : evt.severity === 'warning'
                              ? '#E3AF64'
                              : '#72C6A1'
                        }
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                    ))}
                    <ReferenceLine
                      yAxisId="left"
                      x={currentFrame.tSec}
                      stroke="#61C8D5"
                      strokeWidth={1.75}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="markerObservationUrad"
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
          )}

          {activeTab === 'decisions' && (
            <div className="h-full grid grid-cols-1 lg:grid-cols-[1fr_340px] overflow-hidden">
              <div className="h-full overflow-y-auto px-3 py-2">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 pb-1.5 mb-1.5 text-[10.5px] font-mono-tech"
                  style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <span>
                    {isLegacyHistoricalRun ? 'RE-EVALUATED ENGINE: ' : 'ENGINE: '}
                    <strong style={{ color: 'var(--accent-cyan)' }}>{coverageSummary.ruleVersion}</strong> ({coverageSummary.modeTag} · SIMULATION ONLY)
                    {isLegacyHistoricalRun && (
                      <span style={{ color: 'var(--status-warning)' }}>
                        {' '}· HISTORICAL PRESERVED: {LEGACY_V1_RULE_VERSION} ({historicalDecisions.length} V1 transitions)
                      </span>
                    )}
                  </span>
                  <span>
                    COVERAGE: {coverageSummary.decisiveCount}/{coverageSummary.totalFrames} ({coverageSummary.coveragePct ?? 'N/A'}%) · UNCERTAINTY (VERIFY/INSPECT/NO DATA): {coverageSummary.abstainCount}/{coverageSummary.totalFrames} ({coverageSummary.uncertaintyPct ?? 'N/A'}%)
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-[11.5px]">
                  <thead>
                    <tr
                      style={{
                        color: 'var(--text-secondary)',
                        borderBottom: '1px solid var(--border-subtle)',
                      }}
                    >
                      <th className="py-1.5 pr-2 font-medium w-16">Time</th>
                      <th className="py-1.5 pr-2 font-medium">Decision</th>
                      <th className="py-1.5 pr-2 font-medium">Evidence</th>
                      <th className="py-1.5 pr-2 font-medium hidden xl:table-cell">Rationale</th>
                      <th className="py-1.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {decisionHistory.map((d) => {
                      const isCurrent = Math.abs(d.tSec - currentFrame.tSec) < 0.15;
                      return (
                        <tr
                          key={`${d.tSec}-${d.decisionState}`}
                          style={{
                            backgroundColor: isCurrent ? 'var(--surface-secondary)' : 'transparent',
                            borderBottom: '1px solid var(--border-muted)',
                          }}
                        >
                          <td className="py-1.5 pr-2 font-mono-tech tabular-nums" style={{ color: 'var(--accent-cyan)' }}>
                            {d.tSec.toFixed(1)} s
                          </td>
                          <td className="py-1.5 pr-2">
                            <DecisionStateBadge state={d.decisionState} />
                          </td>
                          <td className="py-1.5 pr-2">
                            <EvidenceStateBadge state={d.evidenceState} />
                          </td>
                          <td className="py-1.5 pr-2 hidden xl:table-cell truncate max-w-[300px]" style={{ color: 'var(--text-secondary)' }}>
                            {d.reason}
                          </td>
                          <td className="py-1.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button size="xs" variant="default" onClick={() => freezeAtTime(d.tSec)}>
                                Inspect
                              </Button>
                              <Button
                                size="xs"
                                variant="ghost"
                                onClick={() => setCompareTimestamps((prev) => ({ a: prev.b, b: d.tSec }))}
                                title="Pin timestamp to compare"
                              >
                                Pin
                              </Button>
                              <Button
                                size="xs"
                                variant="primary"
                                onClick={() => replayFromTime(d.tSec)}
                                title="Replay saved observations from this timestamp"
                              >
                                Replay
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Timestamp Decision Comparison Strip */}
              <div
                className="hidden lg:flex flex-col justify-between p-2.5 text-[11px] overflow-y-auto"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  borderLeft: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div className="font-semibold uppercase tracking-wider text-[10.5px] mb-1.5" style={{ color: 'var(--text-primary)' }}>
                    Compare Pinned Timestamps
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <label className="block">
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Timestamp A</span>
                      <select
                        aria-label="Compare decision timestamp A"
                        value={compareFrameA.tSec}
                        onChange={(e) =>
                          setCompareTimestamps((p) => ({ ...p, a: Number(e.target.value) }))
                        }
                        className="w-full h-6 px-1.5 font-mono-tech text-[10.5px] mt-0.5"
                        style={{
                          backgroundColor: 'var(--surface-primary)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '4px',
                        }}
                      >
                        {decisionHistory.map((d) => (
                          <option key={`a-${d.tSec}`} value={d.tSec}>
                            {d.tSec.toFixed(1)}s · {d.decisionState}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Timestamp B</span>
                      <select
                        aria-label="Compare decision timestamp B"
                        value={compareFrameB.tSec}
                        onChange={(e) =>
                          setCompareTimestamps((p) => ({ ...p, b: Number(e.target.value) }))
                        }
                        className="w-full h-6 px-1.5 font-mono-tech text-[10.5px] mt-0.5"
                        style={{
                          backgroundColor: 'var(--surface-primary)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: '4px',
                        }}
                      >
                        {decisionHistory.map((d) => (
                          <option key={`b-${d.tSec}`} value={d.tSec}>
                            {d.tSec.toFixed(1)}s · {d.decisionState}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="space-y-1.5 font-mono-tech text-[10.5px]">
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-secondary)' }}>A ({compareFrameA.tSec.toFixed(1)}s):</span>
                      <DecisionStateBadge state={evalA.decisionState} />
                    </div>
                    <div className="flex items-center justify-between">
                      <span style={{ color: 'var(--text-secondary)' }}>B ({compareFrameB.tSec.toFixed(1)}s):</span>
                      <DecisionStateBadge state={evalB.decisionState} />
                    </div>
                    <div className="flex items-center justify-between pt-1" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Evidence Shift:</span>
                      <span style={{ color: 'var(--text-primary)' }}>
                        {evalA.evidenceState === evalB.evidenceState
                          ? evalB.evidenceState
                          : `${evalA.evidenceState} → ${evalB.evidenceState}`}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Pin any decision row to compare states across timestamps.
                </div>
              </div>
            </div>
          )}

          {activeTab === 'events' && (
            <div className="h-full overflow-y-auto px-3 py-2">
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead>
                  <tr
                    style={{
                      color: 'var(--text-secondary)',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <th className="py-1.5 pr-3 font-medium w-20">Time</th>
                    <th className="py-1.5 pr-3 font-medium w-28">Category</th>
                    <th className="py-1.5 pr-3 font-medium">Event</th>
                    <th className="py-1.5 font-medium text-right w-24">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {activeExperiment.events.map((evt) => {
                    const sevColor =
                      evt.severity === 'error'
                        ? 'var(--status-error)'
                        : evt.severity === 'warning'
                          ? 'var(--status-warning)'
                          : evt.severity === 'nominal'
                            ? 'var(--status-nominal)'
                            : 'var(--accent-cyan)';
                    const isCurrent = Math.abs(evt.tSec - currentFrame.tSec) < 0.15;
                    return (
                      <tr
                        key={evt.id}
                        style={{
                          backgroundColor: isCurrent ? 'var(--surface-secondary)' : 'transparent',
                          borderBottom: '1px solid var(--border-muted)',
                        }}
                      >
                        <td className="py-1.5 pr-3 font-mono-tech tabular-nums" style={{ color: sevColor }}>
                          {evt.tSec.toFixed(1)} s
                        </td>
                        <td className="py-1.5 pr-3 font-mono-tech text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                          {evt.category}
                        </td>
                        <td className="py-1.5 pr-3">
                          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                            {evt.title}
                          </div>
                          <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {evt.detail}
                          </div>
                        </td>
                        <td className="py-1.5 text-right">
                          <Button size="xs" variant="default" onClick={() => freezeAtTime(evt.tSec)}>
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === 'observations' && (
            <div className="h-full overflow-y-auto px-3 py-2.5 grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                    Researcher Notes (Local Synthetic Run)
                  </span>
                  <ProvenanceTag provenance="simulated-input" compact />
                </div>
                <textarea
                  value={activeExperiment.notes}
                  onChange={(e) => updateActiveExperimentNotes(e.target.value)}
                  rows={4}
                  aria-label="Experiment observations notes"
                  className="w-full p-2 text-[12px] leading-relaxed resize-none"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                  Data Provenance Summary
                </div>
                <div
                  className="p-2.5 space-y-1.5 text-[11px]"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Relative Brightness &amp; Marker Obs</span>
                    <ProvenanceTag provenance="simulated-input" compact />
                  </div>
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Decision Rule Recommendations</span>
                    <ProvenanceTag provenance="proposed-performance" compact />
                  </div>
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Physical Bench Measurements</span>
                    <ProvenanceTag provenance="measured-unavailable" compact />
                  </div>
                  <div className="flex items-center justify-between">
                    <span style={{ color: 'var(--text-secondary)' }}>Missing Observation Intervals</span>
                    <ProvenanceTag provenance="unavailable" compact />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
