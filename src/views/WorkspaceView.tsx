import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { BottomAnalysisPanel } from '../components/analysis/BottomAnalysisPanel';
import { InspectorPanel } from '../components/inspector/InspectorPanel';
import { OpticalBenchCanvas } from '../components/optical/OpticalBenchCanvas';
import { Button } from '../components/ui/Button';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  buildAlgorithmRecommendation,
  evaluateWithSimulationAlgorithm,
  formatSafeTrimsLabel,
  getAlgorithmDescriptor,
} from '../utils/simulationEngineSelector';

export const WorkspaceView: React.FC = () => {
  const {
    activeProject,
    activeExperiment,
    activeAlgorithmMode,
    currentFrame,
    playbackState,
    togglePlayPause,
    stepFrame,
    freezeAtTime,
    focusMode,
    setFocusMode,
    presentationMode,
    setPresentationMode,
    preferences,
    updatePreferences,
    mobileInspectorOpen,
    setMobileInspectorOpen,
  } = useWorkspace();

  const algoDesc = getAlgorithmDescriptor(activeAlgorithmMode);
  const decisionEval = evaluateWithSimulationAlgorithm(
    currentFrame,
    activeProject,
    activeAlgorithmMode,
  );
  const recommendation = buildAlgorithmRecommendation(
    currentFrame,
    activeExperiment.profile,
    activeProject,
    activeAlgorithmMode,
  );

  // PRESENTATION MODE: Reviewer-friendly demonstration layout
  if (presentationMode) {
    const milestones = [
      { label: '01 · Baseline Lock', t: 2.0 },
      { label: '02 · Disturbance Onset', t: activeExperiment.profile.onsetSec },
      { label: '03 · Peak Advisory', t: activeExperiment.profile.onsetSec + 1.2 },
      { label: '04 · Settled Window', t: 18.0 },
    ];

    return (
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
        {/* Presentation Header Strip */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 shrink-0"
          style={{
            backgroundColor: 'var(--surface-primary)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: 'var(--accent-cyan)' }}>
                Presentation Mode · Research Concept Review
              </span>
              <ProvenanceTag provenance="simulated-input" compact />
            </div>
            <h1 className="text-[16px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {activeExperiment.name}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {milestones.map((m) => (
              <Button
                key={m.label}
                size="sm"
                variant={Math.abs(currentFrame.tSec - m.t) < 0.3 ? 'primary' : 'default'}
                onClick={() => freezeAtTime(m.t)}
              >
                {m.label}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setPresentationMode(false)}>
              <ArrowLeft size={13} strokeWidth={1.75} />
              <span>Exit Presentation</span>
            </Button>
          </div>
        </div>

        {/* Presentation Main Content */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_360px] min-h-0 overflow-hidden">
          <div className="min-h-[300px] h-full overflow-hidden">
            <OpticalBenchCanvas
              project={activeProject}
              frame={currentFrame}
              controlLoopEnabled={activeExperiment.profile.controlLoopEnabled}
              showGrid={preferences.showGrid}
              showAnnotations={preferences.showAnnotations}
              showVectorOverlay={preferences.showVectorOverlay}
              hideToolbar
            />
          </div>

          <aside
            className="p-6 flex flex-col justify-between overflow-y-auto"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderLeft: '1px solid var(--border-subtle)',
            }}
          >
            <div className="space-y-5">
              <div>
                <div className="text-[11px] font-mono-tech uppercase tracking-wider mb-1" style={{ color: 'var(--text-muted)' }}>
                  Inspected Timestamp
                </div>
                <div className="text-[24px] font-mono-tech font-semibold tabular-nums" style={{ color: 'var(--accent-cyan)' }}>
                  T = {currentFrame.tSec.toFixed(1)} s
                </div>
              </div>

              <div className="space-y-2 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold uppercase tracking-wider">Synthetic Telemetry</span>
                  <ProvenanceTag provenance="simulated-input" compact />
                </div>
                <div className="grid grid-cols-2 gap-3 text-[13px]">
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Angular Offset |Δθ|</div>
                    <div className="font-mono-tech text-[16px] font-medium tabular-nums">
                      {currentFrame.totalAngularErrUrad.toFixed(1)} µrad
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Est. Rx Power</div>
                    <div className="font-mono-tech text-[16px] font-medium tabular-nums">
                      {currentFrame.rxPowerDbm.toFixed(2)} dBm
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold uppercase tracking-wider">Advisory Interpretation</span>
                  <ProvenanceTag provenance="proposed-performance" compact />
                </div>
                <div className="font-mono-tech text-[10.5px]" style={{ color: 'var(--accent-cyan)' }}>
                  {algoDesc.label} · {decisionEval.decisionState} ({decisionEval.evidenceState})
                </div>
                <div className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {recommendation.actionTitle}
                </div>
                <div className="font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Trims: {formatSafeTrimsLabel(decisionEval)}
                </div>
                <p className="text-[13px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {recommendation.summary}
                </p>
              </div>
            </div>

            <div className="pt-4 mt-4 space-y-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <div className="flex items-center justify-between">
                <Button size="sm" variant="default" onClick={() => stepFrame(-5)}>
                  <ArrowLeft size={13} /> -1.0 s
                </Button>
                <Button size="sm" variant="primary" onClick={togglePlayPause}>
                  {playbackState === 'running' ? <Pause size={13} /> : <Play size={13} />}
                  <span>{playbackState === 'running' ? 'Pause' : 'Play'}</span>
                </Button>
                <Button size="sm" variant="default" onClick={() => stepFrame(5)}>
                  +1.0 s <ArrowRight size={13} />
                </Button>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Educational demonstration only. Physical hardware telemetry is not connected in Phase 1.
              </p>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // FOCUS MODE: Maximized Central Optical Workspace
  if (focusMode) {
    const isPlaying = playbackState === 'running' || playbackState === 'replay';
    return (
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <OpticalBenchCanvas
          project={activeProject}
          frame={currentFrame}
          controlLoopEnabled={activeExperiment.profile.controlLoopEnabled}
          showGrid={preferences.showGrid}
          showAnnotations={preferences.showAnnotations}
          showVectorOverlay={preferences.showVectorOverlay}
          onToggleGrid={() => updatePreferences({ showGrid: !preferences.showGrid })}
          onToggleAnnotations={() =>
            updatePreferences({ showAnnotations: !preferences.showAnnotations })
          }
          onToggleVectors={() =>
            updatePreferences({ showVectorOverlay: !preferences.showVectorOverlay })
          }
        />

        {/* Minimal Floating Focus Control Strip */}
        <div
          className="absolute bottom-3 right-3 z-20 flex items-center gap-2 px-3 py-1.5"
          style={{
            backgroundColor: 'var(--surface-elevated)',
            border: '1px solid var(--border-strong)',
            borderRadius: '4px',
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          <span className="font-mono-tech text-[11px] tabular-nums" style={{ color: 'var(--accent-cyan)' }}>
            T = {currentFrame.tSec.toFixed(1)} s
          </span>
          <Button size="xs" variant="default" onClick={() => stepFrame(-1)} aria-label="Step back">
            <SkipBack size={11} />
          </Button>
          <Button size="xs" variant="primary" onClick={togglePlayPause} aria-label="Play or pause">
            {isPlaying ? <Pause size={11} /> : <Play size={11} />}
          </Button>
          <Button size="xs" variant="default" onClick={() => stepFrame(1)} aria-label="Step forward">
            <SkipForward size={11} />
          </Button>
          <Button size="xs" variant="default" onClick={() => setFocusMode(false)}>
            <Minimize2 size={11} />
            <span>Exit Focus</span>
          </Button>
        </div>
      </div>
    );
  }

  // STANDARD ENGINEERING WORKSPACE LAYOUT
  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
      {/* Upper Workspace Split: Central Optical Bench + Right Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            <OpticalBenchCanvas
              project={activeProject}
              frame={currentFrame}
              controlLoopEnabled={activeExperiment.profile.controlLoopEnabled}
              showGrid={preferences.showGrid}
              showAnnotations={preferences.showAnnotations}
              showVectorOverlay={preferences.showVectorOverlay}
              onToggleGrid={() => updatePreferences({ showGrid: !preferences.showGrid })}
              onToggleAnnotations={() =>
                updatePreferences({ showAnnotations: !preferences.showAnnotations })
              }
              onToggleVectors={() =>
                updatePreferences({ showVectorOverlay: !preferences.showVectorOverlay })
              }
            />
          </div>

          {/* Mobile/Tablet Quick Synthetic Readout Strip (hidden on lg+) */}
          <div
            className="lg:hidden flex items-center justify-between gap-2 px-3 py-2 shrink-0"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-3 font-mono-tech text-[11px] tabular-nums min-w-0">
              <span>
                <span style={{ color: 'var(--text-muted)' }}>|Δθ| </span>
                <strong style={{ color: 'var(--text-primary)' }}>
                  {currentFrame.totalAngularErrUrad.toFixed(1)} µrad
                </strong>
              </span>
              <span>
                <span style={{ color: 'var(--text-muted)' }}>Rx </span>
                <strong style={{ color: 'var(--status-nominal)' }}>
                  {currentFrame.rxPowerDbm.toFixed(1)} dBm
                </strong>
              </span>
            </div>
            <Button
              size="xs"
              variant="primary"
              onClick={() => setMobileInspectorOpen(true)}
            >
              Inspect &amp; Action
            </Button>
          </div>
        </main>

        {/* Desktop Right Inspector Panel (312px) */}
        <div className="hidden lg:block shrink-0 h-full overflow-hidden" style={{ width: 'var(--inspector-width)' }}>
          <InspectorPanel />
        </div>

        {/* Tablet/Mobile Slide-Over Inspector */}
        {mobileInspectorOpen && (
          <div
            className="fixed inset-0 z-40 lg:hidden flex justify-end"
            style={{ backgroundColor: 'rgba(13, 17, 21, 0.72)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Experiment Inspector Drawer"
          >
            <div className="flex-1" onClick={() => setMobileInspectorOpen(false)} />
            <div className="w-80 max-w-[90vw] h-full">
              <InspectorPanel onCloseMobile={() => setMobileInspectorOpen(false)} />
            </div>
          </div>
        )}
      </div>

      {/* Collapsible & Resizable Bottom Analysis Panel */}
      <BottomAnalysisPanel />
    </div>
  );
};
