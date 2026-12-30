import React, { useEffect, useMemo, useState } from 'react';
import { Columns, GitBranch, RotateCcw, SplitSquareHorizontal } from 'lucide-react';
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
import { Button } from '../components/ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../components/ui/DecisionBadges';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { SYNTHETIC_PROJECTS } from '../data/syntheticExperiments';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  DEFAULT_SIMULATION_RULE_VERSION,
  evaluateHistoricalOrSelectedAlgorithm,
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  getAlgorithmDescriptor,
  isLegacyRuleVersion,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
} from '../utils/simulationEngineSelector';

export const ComparisonView: React.FC = () => {
  const {
    activeProject,
    activeExperiment,
    activeAlgorithmMode,
    currentFrame,
    experiments,
    compareLeftId,
    compareRightId,
    setCompareLeftId,
    setCompareRightId,
    whatIfSnapshot,
    captureWhatIfSnapshot,
    updateWhatIfCopy,
    restoreWhatIfOriginal,
    setActiveNav,
  } = useWorkspace();

  const [tabMode, setTabMode] = useState<'what-if' | 'before-after'>(
    whatIfSnapshot ? 'what-if' : 'before-after',
  );
  const [inspectTime, setInspectTime] = useState(8.4);
  const [splitPercent, setSplitPercent] = useState(50);
  const [viewMode, setViewMode] = useState<'split-overlay' | 'side-by-side'>('split-overlay');
  const [selectedControl, setSelectedControl] = useState<
    'relativeBrightnessPct' | 'markerObservationUrad' | 'observationAvailable' | 'obstructionActive'
  >('relativeBrightnessPct');

  useEffect(() => {
    if (whatIfSnapshot) {
      setTabMode('what-if');
    }
  }, [whatIfSnapshot]);

  const leftExp = experiments.find((e) => e.id === compareLeftId) ?? experiments[0];
  const rightExp = experiments.find((e) => e.id === compareRightId) ?? experiments[1] ?? experiments[0];

  const leftProj =
    SYNTHETIC_PROJECTS.find((p) => p.id === leftExp.projectId) ?? SYNTHETIC_PROJECTS[0];
  const rightProj =
    SYNTHETIC_PROJECTS.find((p) => p.id === rightExp.projectId) ?? SYNTHETIC_PROJECTS[0];

  const leftFrame =
    leftExp.frames.find((f) => f.tSec >= inspectTime) ?? leftExp.frames[leftExp.frames.length - 1];
  const rightFrame =
    rightExp.frames.find((f) => f.tSec >= inspectTime) ?? rightExp.frames[rightExp.frames.length - 1];

  const mergedChart = useMemo(() => {
    return leftExp.frames.map((lf, i) => ({
      tSec: lf.tSec,
      beforeErr: lf.totalAngularErrUrad,
      afterErr: rightExp.frames[i]?.totalAngularErrUrad ?? lf.totalAngularErrUrad,
    }));
  }, [leftExp.frames, rightExp.frames]);

  const errDelta = rightFrame.totalAngularErrUrad - leftFrame.totalAngularErrUrad;
  const powerDelta = rightFrame.rxPowerDbm - leftFrame.rxPowerDbm;

  const activeAlgoDesc = getAlgorithmDescriptor(activeAlgorithmMode);
  const whatIfAlgo = whatIfSnapshot?.algorithmVersion ?? activeAlgorithmMode;
  const origEval = whatIfSnapshot
    ? evaluateWithSimulationAlgorithm(whatIfSnapshot.originalFrame, activeProject, whatIfAlgo)
    : null;
  const modEval = whatIfSnapshot
    ? evaluateWithSimulationAlgorithm(whatIfSnapshot.modifiedFrame, activeProject, whatIfAlgo)
    : null;

  const leftRule = resolveHistoricalAlgorithmVersion(
    leftExp.algorithmVersion ?? leftExp.profile.algorithmVersion,
    leftExp.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
  );
  const rightRule = resolveHistoricalAlgorithmVersion(
    rightExp.algorithmVersion ?? rightExp.profile.algorithmVersion,
    rightExp.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
  );
  const leftRuleLabel = isLegacyRuleVersion(leftRule)
    ? `Legacy V1 (${LEGACY_V1_RULE_VERSION})`
    : getAlgorithmDescriptor(leftRule).shortLabel;
  const rightRuleLabel = isLegacyRuleVersion(rightRule)
    ? `Legacy V1 (${LEGACY_V1_RULE_VERSION})`
    : getAlgorithmDescriptor(rightRule).shortLabel;
  const leftEval = evaluateHistoricalOrSelectedAlgorithm(leftFrame, leftProj, leftRule);
  const rightEval = evaluateHistoricalOrSelectedAlgorithm(rightFrame, rightProj, rightRule);

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
      {/* Header & Mode Switch */}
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
              {tabMode === 'what-if'
                ? 'What-If Analysis — Isolated Snapshot Comparison'
                : 'Before & After — Synthetic Run Comparison'}
            </h1>
            <ProvenanceTag provenance="simulated-input" />
          </div>
          <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {tabMode === 'what-if'
              ? 'Modify one synthetic observation on an independent copy while preserving the original experiment snapshot.'
              : `Independent Comparison Cursor: T = ${inspectTime.toFixed(1)} s · Workspace Clock: ${currentFrame.tSec.toFixed(1)} s (sync optional).`}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant={tabMode === 'what-if' ? 'primary' : 'default'}
            onClick={() => setTabMode('what-if')}
          >
            <GitBranch size={13} />
            <span>What-If Analysis</span>
          </Button>
          <Button
            size="sm"
            variant={tabMode === 'before-after' ? 'primary' : 'default'}
            onClick={() => setTabMode('before-after')}
          >
            <SplitSquareHorizontal size={13} />
            <span>Before &amp; After</span>
          </Button>
        </div>
      </div>

      {/* WHAT-IF ANALYSIS VIEW */}
      {tabMode === 'what-if' ? (
        !whatIfSnapshot || !origEval || !modEval ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div
              className="max-w-md w-full p-6 text-center space-y-3"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
              }}
            >
              <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                Capture a Simulation Snapshot for What-If Analysis
              </div>
              <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                Pause and capture the current timestamp from{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{activeExperiment.id}</strong> to
                test how changing a single synthetic observation alters the recommendation and evidence state.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Button size="sm" variant="primary" onClick={captureWhatIfSnapshot}>
                  <GitBranch size={13} />
                  <span>Capture Snapshot Now</span>
                </Button>
                <Button size="sm" variant="default" onClick={() => setActiveNav('workspace')}>
                  Back to Workspace
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            {/* Control Strip: Select 1 observation to modify + Restore */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 shrink-0"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-2 flex-wrap text-[12px]">
                <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                  SNAPSHOT: {whatIfSnapshot.sourceExperimentId} @ T = {whatIfSnapshot.timestampSec.toFixed(1)}s
                </span>

                <select
                  aria-label="Select synthetic observation to modify"
                  value={selectedControl}
                  onChange={(e) => {
                    const next = e.target.value as typeof selectedControl;
                    setSelectedControl(next);
                    restoreWhatIfOriginal();
                  }}
                  className="h-7 px-2 text-[11.5px]"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <option value="relativeBrightnessPct">Modify: Relative Brightness (%)</option>
                  <option value="markerObservationUrad">Modify: Marker Observation (µrad)</option>
                  <option value="observationAvailable">Modify: Observation Availability</option>
                  <option value="obstructionActive">Modify: Simulated Obstruction</option>
                </select>

                {selectedControl === 'relativeBrightnessPct' && (
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="What-If brightness slider"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={whatIfSnapshot.modifiedFrame.relativeBrightnessPct ?? 0}
                      onChange={(e) =>
                        updateWhatIfCopy('relativeBrightnessPct', {
                          relativeBrightnessPct: Number(e.target.value),
                        })
                      }
                      className="w-32 accent-[#61C8D5] cursor-pointer"
                    />
                    <span className="font-mono-tech text-[11px] tabular-nums w-12">
                      {(whatIfSnapshot.modifiedFrame.relativeBrightnessPct ?? 0).toFixed(0)}%
                    </span>
                  </div>
                )}

                {selectedControl === 'markerObservationUrad' && (
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="What-If marker slider"
                      type="range"
                      min={-280}
                      max={280}
                      step={5}
                      value={whatIfSnapshot.modifiedFrame.markerObservationUrad ?? 0}
                      onChange={(e) =>
                        updateWhatIfCopy('markerObservationUrad', {
                          markerObservationUrad: Number(e.target.value),
                        })
                      }
                      className="w-32 accent-[#61C8D5] cursor-pointer"
                    />
                    <span className="font-mono-tech text-[11px] tabular-nums w-16">
                      {(whatIfSnapshot.modifiedFrame.markerObservationUrad ?? 0).toFixed(0)} µrad
                    </span>
                  </div>
                )}

                {selectedControl === 'observationAvailable' && (
                  <Button
                    size="xs"
                    variant={whatIfSnapshot.modifiedFrame.observationAvailable ? 'default' : 'danger'}
                    onClick={() =>
                      updateWhatIfCopy('observationAvailable', {
                        observationAvailable: !whatIfSnapshot.modifiedFrame.observationAvailable,
                      })
                    }
                  >
                    {whatIfSnapshot.modifiedFrame.observationAvailable ? 'Set Unavailable' : 'Restore Available'}
                  </Button>
                )}

                {selectedControl === 'obstructionActive' && (
                  <Button
                    size="xs"
                    variant={whatIfSnapshot.modifiedFrame.obstructionActive ? 'danger' : 'default'}
                    onClick={() =>
                      updateWhatIfCopy('obstructionActive', {
                        obstructionActive: !whatIfSnapshot.modifiedFrame.obstructionActive,
                      })
                    }
                  >
                    {whatIfSnapshot.modifiedFrame.obstructionActive ? 'Clear Obstruction' : 'Insert Obstruction'}
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button size="xs" variant="default" onClick={captureWhatIfSnapshot}>
                  Recapture Current
                </Button>
                <Button
                  size="xs"
                  variant="primary"
                  onClick={restoreWhatIfOriginal}
                  disabled={whatIfSnapshot.modifiedField === 'none'}
                >
                  <RotateCcw size={11} />
                  <span>Restore Original</span>
                </Button>
              </div>
            </div>

            {/* Side-by-Side Optical Canvases */}
            <div
              className="grid grid-cols-1 lg:grid-cols-2 h-[300px] shrink-0"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div className="min-h-0 overflow-hidden" style={{ borderRight: '1px solid var(--border-subtle)' }}>
                <OpticalBenchCanvas
                  project={activeProject}
                  frame={whatIfSnapshot.originalFrame}
                  controlLoopEnabled={activeExperiment.profile.controlLoopEnabled}
                  compactMode
                  headerLabel={`ORIGINAL SNAPSHOT · ${origEval.decisionState}`}
                />
              </div>
              <div className="min-h-0 overflow-hidden">
                <OpticalBenchCanvas
                  project={activeProject}
                  frame={whatIfSnapshot.modifiedFrame}
                  controlLoopEnabled={activeExperiment.profile.controlLoopEnabled}
                  compactMode
                  headerLabel={`MODIFIED WHAT-IF COPY · ${modEval.decisionState}`}
                />
              </div>
            </div>

            {/* Highlighted Changes & Decision Comparison Table */}
            <div className="p-4 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-4">
              <div
                className="overflow-hidden"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                <div
                  className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-between"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <span>What Changed (Original vs. Modified Copy)</span>
                  <span className="font-mono-tech text-[10px]" style={{ color: 'var(--status-nominal)' }}>
                    ORIGINAL PRESERVED
                  </span>
                </div>

                <table className="w-full text-left border-collapse text-[12px]">
                  <thead>
                    <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <th className="px-3 py-1.5 font-medium">Dimension</th>
                      <th className="px-3 py-1.5 font-medium">Original</th>
                      <th className="px-3 py-1.5 font-medium">Modified</th>
                      <th className="px-3 py-1.5 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-tech text-[11.5px] tabular-nums">
                    {[
                      {
                        label: 'Relative Brightness',
                        orig:
                          whatIfSnapshot.originalFrame.relativeBrightnessPct !== null
                            ? `${whatIfSnapshot.originalFrame.relativeBrightnessPct.toFixed(1)}%`
                            : 'UNAVAILABLE',
                        mod:
                          whatIfSnapshot.modifiedFrame.relativeBrightnessPct !== null
                            ? `${whatIfSnapshot.modifiedFrame.relativeBrightnessPct.toFixed(1)}%`
                            : 'UNAVAILABLE',
                      },
                      {
                        label: 'Marker Observation',
                        orig:
                          whatIfSnapshot.originalFrame.markerObservationUrad !== null
                            ? `${whatIfSnapshot.originalFrame.markerObservationUrad.toFixed(1)} µrad`
                            : 'UNAVAILABLE',
                        mod:
                          whatIfSnapshot.modifiedFrame.markerObservationUrad !== null
                            ? `${whatIfSnapshot.modifiedFrame.markerObservationUrad.toFixed(1)} µrad`
                            : 'UNAVAILABLE',
                      },
                      {
                        label: 'Availability / Obstruction',
                        orig: `${whatIfSnapshot.originalFrame.observationAvailable ? 'AVAIL' : 'MISSING'} / ${whatIfSnapshot.originalFrame.obstructionActive ? 'OCCLUDED' : 'CLEAR'}`,
                        mod: `${whatIfSnapshot.modifiedFrame.observationAvailable ? 'AVAIL' : 'MISSING'} / ${whatIfSnapshot.modifiedFrame.obstructionActive ? 'OCCLUDED' : 'CLEAR'}`,
                      },
                      {
                        label: 'Decision State',
                        orig: origEval.decisionState,
                        mod: modEval.decisionState,
                      },
                      {
                        label: 'Evidence State',
                        orig: origEval.evidenceState,
                        mod: modEval.evidenceState,
                      },
                      {
                        label: `Proposed Trims (${activeAlgoDesc.id.toUpperCase()})`,
                        orig: formatSafeTrimsLabel(origEval),
                        mod: formatSafeTrimsLabel(modEval),
                      },
                    ].map((row) => {
                      const changed = row.orig !== row.mod;
                      return (
                        <tr
                          key={row.label}
                          style={{
                            backgroundColor: changed ? 'var(--accent-cyan-dim)' : 'transparent',
                            borderBottom: '1px solid var(--border-muted)',
                          }}
                        >
                          <td className="px-3 py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>
                            {row.label}
                          </td>
                          <td className="px-3 py-2">{row.orig}</td>
                          <td className="px-3 py-2" style={{ color: changed ? 'var(--accent-cyan)' : 'var(--text-primary)' }}>
                            {row.mod}
                          </td>
                          <td className="px-3 py-2 text-right text-[10px]">
                            <span style={{ color: changed ? 'var(--status-warning)' : 'var(--text-muted)' }}>
                              {changed ? 'CHANGED' : 'UNCHANGED'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div
                className="p-3 space-y-3"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                <div className="text-[11px] font-semibold uppercase tracking-wider">
                  Resulting Explanation Delta
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Original Decision</span>
                    <DecisionStateBadge state={origEval.decisionState} />
                  </div>
                  <div className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {origEval.reason}
                  </div>
                </div>
                <div className="space-y-1.5 pt-2.5" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Modified Copy Decision</span>
                    <div className="flex items-center gap-1.5">
                      <EvidenceStateBadge state={modEval.evidenceState} />
                      <DecisionStateBadge state={modEval.decisionState} />
                    </div>
                  </div>
                  <div className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {modEval.recommendationTitle}
                  </div>
                  <div className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    {modEval.reason}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        /* BEFORE & AFTER RUN SPLIT VIEW (Preserved Phase 1/2 functionality) */
        <>
          <div
            className="flex items-center justify-end gap-2 px-4 py-2 shrink-0"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <Button
              size="xs"
              variant={viewMode === 'split-overlay' ? 'primary' : 'default'}
              onClick={() => setViewMode('split-overlay')}
            >
              <SplitSquareHorizontal size={12} />
              <span>Split Wipe</span>
            </Button>
            <Button
              size="xs"
              variant={viewMode === 'side-by-side' ? 'primary' : 'default'}
              onClick={() => setViewMode('side-by-side')}
            >
              <Columns size={12} />
              <span>Side by Side</span>
            </Button>
          </div>

          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-3 px-4 py-2.5 shrink-0 items-center"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[10px] px-1.5 py-0.5" style={{ backgroundColor: 'var(--status-warning-dim)', color: 'var(--status-warning)', border: '1px solid var(--status-warning-border)', borderRadius: '4px' }}>
                BEFORE (A)
              </span>
              <select
                aria-label="Select Before experiment"
                value={leftExp.id}
                onChange={(e) => setCompareLeftId(e.target.value)}
                className="flex-1 h-7 px-2 text-[11.5px] min-w-0"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                {experiments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.id} — {e.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[10px] px-1.5 py-0.5" style={{ backgroundColor: 'var(--accent-cyan-dim)', color: 'var(--accent-cyan)', border: '1px solid var(--accent-cyan-border)', borderRadius: '4px' }}>
                AFTER (B)
              </span>
              <select
                aria-label="Select After experiment"
                value={rightExp.id}
                onChange={(e) => setCompareRightId(e.target.value)}
                className="flex-1 h-7 px-2 text-[11.5px] min-w-0"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                {experiments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.id} — {e.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] shrink-0" style={{ color: 'var(--text-secondary)' }}>
                Compare Cursor
              </span>
              <input
                type="range"
                min={0}
                max={Math.min(leftExp.profile.durationSec, rightExp.profile.durationSec)}
                step={0.2}
                value={inspectTime}
                onChange={(e) => setInspectTime(Number(e.target.value))}
                aria-label="Comparison timestamp slider"
                className="flex-1 min-w-[90px] accent-[#61C8D5] cursor-pointer"
              />
              <span className="font-mono-tech text-[11px] tabular-nums w-14 text-right whitespace-nowrap shrink-0">
                {inspectTime.toFixed(1)} s
              </span>
              <Button
                size="xs"
                variant="default"
                onClick={() => setInspectTime(currentFrame.tSec)}
                title="Synchronize comparison cursor with current workspace clock"
              >
                <span>Sync ({currentFrame.tSec.toFixed(1)}s)</span>
              </Button>
            </div>
          </div>

          {viewMode === 'split-overlay' ? (
            <div className="shrink-0" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  className="font-mono-tech text-[10px] px-2 py-0.5"
                  style={{
                    backgroundColor: 'var(--surface-elevated)',
                    border: '1px solid var(--status-warning-border)',
                    borderRadius: '4px',
                    color: 'var(--status-warning)',
                  }}
                >
                  BEFORE · {leftExp.id} (|Δθ| {leftFrame.totalAngularErrUrad.toFixed(1)} µrad)
                </div>
                <div
                  className="font-mono-tech text-[10px] px-2 py-0.5"
                  style={{
                    backgroundColor: 'var(--surface-elevated)',
                    border: '1px solid var(--accent-cyan-border)',
                    borderRadius: '4px',
                    color: 'var(--accent-cyan)',
                  }}
                >
                  AFTER · {rightExp.id} (|Δθ| {rightFrame.totalAngularErrUrad.toFixed(1)} µrad)
                </div>
              </div>
              <div className="relative h-[260px] sm:h-[310px] overflow-hidden">
                <div className="absolute inset-0">
                  <OpticalBenchCanvas
                    project={rightProj}
                    frame={rightFrame}
                    controlLoopEnabled={rightExp.profile.controlLoopEnabled}
                    hideToolbar
                  />
                </div>
                <div
                  className="absolute inset-0"
                  style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                >
                  <OpticalBenchCanvas
                    project={leftProj}
                    frame={leftFrame}
                    controlLoopEnabled={leftExp.profile.controlLoopEnabled}
                    hideToolbar
                  />
                </div>
                <div
                  className="absolute top-0 bottom-0 w-[2px] pointer-events-none"
                  style={{ left: `${splitPercent}%`, backgroundColor: 'var(--accent-cyan)' }}
                />
                <div
                  className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1"
                  style={{
                    backgroundColor: 'var(--surface-elevated)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '4px',
                  }}
                >
                  <span className="font-mono-tech text-[10px] whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                    SPLIT WIPE
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={splitPercent}
                    onChange={(e) => setSplitPercent(Number(e.target.value))}
                    aria-label="Interactive split wipe divider"
                    className="w-28 sm:w-36 accent-[#61C8D5] cursor-ew-resize"
                  />
                  <span className="font-mono-tech text-[10px] tabular-nums w-8 text-right">
                    {splitPercent}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="grid grid-cols-1 lg:grid-cols-2 h-[320px] shrink-0"
              style={{ borderBottom: '1px solid var(--border-subtle)' }}
            >
              <div className="min-h-0 overflow-hidden" style={{ borderRight: '1px solid var(--border-subtle)' }}>
                <OpticalBenchCanvas
                  project={leftProj}
                  frame={leftFrame}
                  controlLoopEnabled={leftExp.profile.controlLoopEnabled}
                  compactMode
                  headerLabel={`BEFORE · ${leftExp.id}`}
                />
              </div>
              <div className="min-h-0 overflow-hidden">
                <OpticalBenchCanvas
                  project={rightProj}
                  frame={rightFrame}
                  controlLoopEnabled={rightExp.profile.controlLoopEnabled}
                  compactMode
                  headerLabel={`AFTER · ${rightExp.id}`}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] flex-1 min-h-[220px]">
            <div
              className="p-4"
              style={{
                backgroundColor: 'var(--surface-primary)',
                borderRight: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider">
                  Observation Delta @ {inspectTime.toFixed(1)} s
                </span>
                <ProvenanceTag provenance="simulated-input" compact />
              </div>

              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr style={{ color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                    <th className="py-1.5 font-medium">Synthetic Variable</th>
                    <th className="py-1.5 font-medium text-right">Before</th>
                    <th className="py-1.5 font-medium text-right">After</th>
                    <th className="py-1.5 font-medium text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="font-mono-tech tabular-nums text-[11.5px]">
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>Total Offset |Δθ|</td>
                    <td className="py-2 text-right">{leftFrame.totalAngularErrUrad.toFixed(1)} µrad</td>
                    <td className="py-2 text-right">{rightFrame.totalAngularErrUrad.toFixed(1)} µrad</td>
                    <td
                      className="py-2 text-right"
                      style={{ color: errDelta <= 0 ? 'var(--status-nominal)' : 'var(--status-warning)' }}
                    >
                      {errDelta >= 0 ? '+' : ''}
                      {errDelta.toFixed(1)} µrad
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>Est. Rx Power</td>
                    <td className="py-2 text-right">{leftFrame.rxPowerDbm.toFixed(2)} dBm</td>
                    <td className="py-2 text-right">{rightFrame.rxPowerDbm.toFixed(2)} dBm</td>
                    <td
                      className="py-2 text-right"
                      style={{ color: powerDelta >= 0 ? 'var(--status-nominal)' : 'var(--status-warning)' }}
                    >
                      {powerDelta >= 0 ? '+' : ''}
                      {powerDelta.toFixed(2)} dB
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>QPD Radial Offset</td>
                    <td className="py-2 text-right">
                      {Math.hypot(leftFrame.qpdOffsetXUm, leftFrame.qpdOffsetYUm).toFixed(1)} µm
                    </td>
                    <td className="py-2 text-right">
                      {Math.hypot(rightFrame.qpdOffsetXUm, rightFrame.qpdOffsetYUm).toFixed(1)} µm
                    </td>
                    <td className="py-2 text-right" style={{ color: 'var(--text-secondary)' }}>
                      Synthetic
                    </td>
                  </tr>
                  <tr style={{ borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>Rule Engine</td>
                    <td className="py-2 text-right text-[10.5px]">{leftRuleLabel}</td>
                    <td className="py-2 text-right text-[10.5px]">{rightRuleLabel}</td>
                    <td className="py-2 text-right text-[10.5px]" style={{ color: 'var(--text-muted)' }}>SIM ONLY</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>Decision (Evidence)</td>
                    <td className="py-2 text-right text-[10.5px]">{leftEval.decisionState}</td>
                    <td className="py-2 text-right text-[10.5px]">{rightEval.decisionState}</td>
                    <td className="py-2 text-right text-[10.5px]" style={{ color: 'var(--accent-cyan)' }}>
                      {leftEval.decisionState === rightEval.decisionState ? 'SAME' : 'SHIFT'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans" style={{ color: 'var(--text-secondary)' }}>Safe Trim Output</td>
                    <td className="py-2 text-right text-[10px]">{formatSafeTrimsLabel(leftEval)}</td>
                    <td className="py-2 text-right text-[10px]">{formatSafeTrimsLabel(rightEval)}</td>
                    <td className="py-2 text-right text-[10px]" style={{ color: 'var(--text-muted)' }}>Guarded</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-4 flex flex-col min-h-[200px]" style={{ backgroundColor: 'var(--surface-primary)' }}>
              <div className="flex items-center justify-between mb-2 text-[11px]">
                <span className="font-semibold tracking-wider">
                  <span className="uppercase">Overlaid Angular Error Trajectory</span> (µrad)
                </span>
                <div className="flex items-center gap-3 font-mono-tech">
                  <span style={{ color: 'var(--status-warning)' }}>— Before ({leftExp.id})</span>
                  <span style={{ color: 'var(--accent-cyan)' }}>— After ({rightExp.id})</span>
                </div>
              </div>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mergedChart} margin={{ top: 6, right: 16, left: 0, bottom: 2 }}>
                    <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="tSec"
                      tick={{ fill: '#76838F', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      tickFormatter={(v: number) => `${v}s`}
                      minTickGap={36}
                    />
                    <YAxis
                      tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      width={42}
                      unit="µ"
                    />
                    <RechartsTooltip
                      contentStyle={{
                        backgroundColor: '#20272E',
                        border: '1px solid #414D58',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontFamily: 'IBM Plex Mono',
                      }}
                    />
                    <ReferenceLine x={inspectTime} stroke="#E6EBEF" strokeDasharray="3 3" />
                    <Line
                      type="monotone"
                      dataKey="beforeErr"
                      name="Before (µrad)"
                      stroke="#E3AF64"
                      strokeWidth={1.6}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="afterErr"
                      name="After (µrad)"
                      stroke="#61C8D5"
                      strokeWidth={1.75}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
