import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { HeroOpticalDiagram } from '../components/landing/HeroOpticalDiagram';
import { SignatureDemoPanel } from '../components/landing/SignatureDemoPanel';
import { OpticalBenchCanvas } from '../components/optical/OpticalBenchCanvas';
import { Button } from '../components/ui/Button';
import { OptiAlignLogo } from '../components/ui/OptiAlignLogo';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { createPresetExperiments, SYNTHETIC_PROJECTS } from '../data/syntheticExperiments';
import { useWorkspace } from '../state/WorkspaceContext';

const SLIDES = [
  { id: 'title', num: '01', label: 'Thesis' },
  { id: 'methodology', num: '02', label: 'Evidence Flow' },
  { id: 'demo', num: '03', label: 'Interactive Demo' },
  { id: 'bench', num: '04', label: 'Optical Bench' },
  { id: 'benchmarks', num: '05', label: 'Methodology & Metrics' },
  { id: 'closing', num: '06', label: 'Summary' },
] as const;

export const PresentationDeckView: React.FC = () => {
  const {
    appVersion,
    authMode,
    currentUser,
    isReviewer,
    benchmarkHistory,
    activeExperiment,
    activeProject,
    currentFrame,
    preferences,
    exitPresentationSurface,
  } = useWorkspace();

  const [slideIdx, setSlideIdx] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );
  const [fullscreenNote, setFullscreenNote] = useState<string | null>(null);

  // Respect permissions: only display authorized workspace/benchmark records when authenticated
  const safeBenchProject =
    authMode === 'authenticated' ? activeProject : SYNTHETIC_PROJECTS[0];
  const safePresets = createPresetExperiments();
  const safeExperiment =
    authMode === 'authenticated'
      ? activeExperiment
      : safePresets[2] ?? safePresets[0];
  const safeFrame =
    authMode === 'authenticated'
      ? currentFrame
      : safeExperiment.frames[Math.min(38, safeExperiment.frames.length - 1)];

  const authorizedLatestBenchmark =
    authMode === 'authenticated' && benchmarkHistory.length > 0
      ? benchmarkHistory[0]
      : null;

  const toggleFullscreen = useCallback(async () => {
    setFullscreenNote(null);
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setFullscreenNote('Browser blocked fullscreen API; continue in maximized presentation layout.');
    }
  }, []);

  const handleExit = useCallback(() => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    }
    exitPresentationSurface();
  }, [exitPresentationSurface]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        setSlideIdx((prev) => Math.min(SLIDES.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSlideIdx((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleExit();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleExit, toggleFullscreen]);

  const currentSlide = SLIDES[slideIdx];

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Minimal Distraction-Free Presenter Header */}
      <header
        className="px-4 sm:px-6 h-14 flex items-center justify-between gap-3 shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <OptiAlignLogo compact subtitle="PRESENTATION" />
          <span
            className="hidden sm:inline font-mono-tech text-[11px]"
            style={{ color: 'var(--accent-cyan)' }}
          >
            SECTION {currentSlide.num} / 06 · {currentSlide.label.toUpperCase()}
          </span>
          <ProvenanceTag provenance="simulated-input" compact />
          {currentUser && (
            <span
              className="hidden md:inline font-mono-tech px-2 py-0.5 text-[10px] uppercase"
              style={{
                backgroundColor: isReviewer
                  ? 'var(--status-warning-dim)'
                  : 'var(--accent-cyan-dim)',
                color: isReviewer ? 'var(--status-warning)' : 'var(--accent-cyan)',
                borderRadius: '4px',
              }}
            >
              {currentUser.role} · {currentUser.username}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="default"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span className="hidden sm:inline">{isFullscreen ? 'Windowed' : 'Fullscreen'}</span>
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={handleExit}
            aria-label="Exit presentation mode"
          >
            <X size={13} />
            <span>Exit Presentation</span>
          </Button>
        </div>
      </header>

      {fullscreenNote && (
        <div
          className="px-6 py-1.5 font-mono-tech text-[11px] shrink-0"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            borderBottom: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {fullscreenNote}
        </div>
      )}

      {/* Slide Content Stage */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-8 lg:px-12 py-6 sm:py-8">
        <div className="max-w-6xl mx-auto">
          {currentSlide.id === 'title' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-5">
                <div className="font-mono-tech text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  01 · RESEARCH OVERVIEW
                </div>
                <h1 className="text-[32px] sm:text-[42px] font-semibold leading-[1.12]">
                  Same Signal Drop.
                  <br />
                  Different Decisions.
                </h1>
                <p className="text-[16px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  OptiAlign investigates Free Space Optics (FSO) alignment guidance when scalar
                  received power drops cannot uniquely diagnose mechanical pointing error versus
                  channel attenuation or obstruction.
                </p>
                <div
                  className="p-4 text-[13px] space-y-1"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <div className="font-mono-tech text-[11px]" style={{ color: 'var(--status-warning)' }}>
                    SYNTHETIC RESEARCH PROTOTYPE · {appVersion}
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    Use Left / Right arrow keys or controls below to step through sections.
                  </div>
                </div>
              </div>
              <div className="lg:col-span-7">
                <HeroOpticalDiagram />
              </div>
            </div>
          )}

          {currentSlide.id === 'methodology' && (
            <div className="space-y-6">
              <div>
                <div className="font-mono-tech text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  02 · EVIDENCE PIPELINE
                </div>
                <h2 className="text-[28px] sm:text-[34px] font-semibold mt-1">
                  Four Deterministic Stages Before Mirror Actuation
                </h2>
              </div>

              <div
                className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:grid-rows-2 border border-[#303941] rounded-[6px]"
                style={{ backgroundColor: 'var(--surface-primary)' }}
              >
                {[
                  {
                    n: '01 — THE OBSERVATION',
                    desc: 'Capture scalar brightness alongside marker centroid coordinates and availability flags at synchronized simulation steps.',
                  },
                  {
                    n: '02 — THE UNCERTAINTY',
                    desc: 'Identify low optical margin, simulated occlusion, unavailable fields, or physically inconsistent channel readings.',
                  },
                  {
                    n: '03 — THE RECOMMENDATION',
                    desc: 'Classify without hidden scenario labels into HOLD, CORRECTION SUGGESTED, INSPECT, NO DATA, or VERIFY.',
                  },
                  {
                    n: '04 — THE EVIDENCE',
                    desc: 'Grade reasoning qualitatively as Sufficient evidence, Limited evidence, Conflicting observations, or Insufficient data.',
                  },
                ].map((box) => (
                  <div key={box.n} className="p-6 border-b border-r border-[#303941] space-y-2">
                    <div className="font-mono-tech text-[13px] font-semibold" style={{ color: 'var(--accent-cyan)' }}>
                      {box.n}
                    </div>
                    <p className="text-[15.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {box.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {currentSlide.id === 'demo' && (
            <div className="space-y-5">
              <div>
                <div className="font-mono-tech text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  03 · LIVE SYNTHETIC DEMONSTRATION
                </div>
                <h2 className="text-[26px] sm:text-[32px] font-semibold mt-1">
                  One Observation. Multiple Explanations.
                </h2>
              </div>
              <SignatureDemoPanel compact />
            </div>
          )}

          {currentSlide.id === 'bench' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono-tech text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                    04 · OPTICAL CHANNEL VISUALIZATION
                  </div>
                  <h2 className="text-[26px] sm:text-[30px] font-semibold mt-1">
                    {safeExperiment.name}
                  </h2>
                </div>
                <span className="font-mono-tech text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  {authMode === 'authenticated'
                    ? `Authorized session frame · T = ${safeFrame.tSec.toFixed(1)} s`
                    : 'Safe public educational preset frame'}
                </span>
              </div>

              <div
                className="h-[230px] sm:h-[360px] lg:h-[420px] overflow-hidden"
                style={{ border: '1px solid var(--border-subtle)', borderRadius: '6px' }}
              >
                <OpticalBenchCanvas
                  project={safeBenchProject}
                  frame={safeFrame}
                  controlLoopEnabled={safeExperiment.profile.controlLoopEnabled}
                  showGrid={preferences.showGrid}
                  showAnnotations={preferences.showAnnotations}
                  showVectorOverlay={preferences.showVectorOverlay}
                  hideToolbar
                />
              </div>
            </div>
          )}

          {currentSlide.id === 'benchmarks' && (
            <div className="space-y-6">
              <div>
                <div className="font-mono-tech text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  05 · COMPARATIVE BENCHMARK METHODOLOGY
                </div>
                <h2 className="text-[26px] sm:text-[32px] font-semibold mt-1">
                  Baseline Thresholding vs. Evidence-Guided Logic
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div
                  className="p-6 space-y-3"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '6px',
                  }}
                >
                  <div className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--text-primary)' }}>
                    Evaluation Protocol
                  </div>
                  <ul className="space-y-2.5 text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>
                    <li>• Identical synthetic frames pass into Method A (Brightness Baseline) and Method B (OptiAlign).</li>
                    <li>• Scenario labels remain isolated from decision functions.</li>
                    <li>• Seeded PRNG batches preserve full reproducibility and Disagreements & Uncertainty inspection.</li>
                    <li>• Rates display explicit numerators and denominators (or N/A when denominator = 0).</li>
                  </ul>
                </div>

                <div
                  className="p-6 space-y-3"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '6px',
                  }}
                >
                  <div className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--accent-cyan)' }}>
                    Stored Benchmark Data (Permission-Aware)
                  </div>
                  {authorizedLatestBenchmark ? (
                    <div className="space-y-2 text-[14px]">
                      <div className="font-mono-tech" style={{ color: 'var(--status-nominal)' }}>
                        AUTHORIZED RUN: {authorizedLatestBenchmark.id}
                      </div>
                      <p style={{ color: 'var(--text-secondary)' }}>
                        Seed {authorizedLatestBenchmark.seed} · Total Experiments:{' '}
                        {authorizedLatestBenchmark.totalExperiments} · Mode:{' '}
                        {authorizedLatestBenchmark.mode} · Rule Version:{' '}
                        {authorizedLatestBenchmark.ruleVersion}.
                      </p>
                      <p className="text-[13px]" style={{ color: 'var(--text-muted)' }}>
                        Full benchmark tables and PDF reports remain inspectable inside the Workspace Benchmark Lab and Reports tabs.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2 text-[14.5px]" style={{ color: 'var(--text-secondary)' }}>
                      <div className="flex items-center gap-2 font-mono-tech text-[12px]" style={{ color: 'var(--status-warning)' }}>
                        <Lock size={14} />
                        <span>
                          {authMode === 'authenticated'
                            ? 'No benchmark runs recorded yet in SQLite.'
                            : authMode === 'offline-local'
                              ? 'Offline Local Mode: SQLite benchmarks, user management, Audit History, and saved server report snapshots are unavailable until signed in.'
                              : 'Protected SQLite benchmark records are omitted in public mode.'}
                        </span>
                      </div>
                      <p>
                        Sign in to Open Workspace as an Operator or Reviewer to view stored SQLite benchmark metrics without fabricating results.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {currentSlide.id === 'closing' && (
            <div
              className="p-8 space-y-6"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
              }}
            >
              <div>
                <div className="font-mono-tech text-[12px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  06 · CLOSING SUMMARY &amp; LIMITATIONS
                </div>
                <h2 className="text-[28px] sm:text-[34px] font-semibold mt-1">
                  Summary &amp; Research Next Steps
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[15px]">
                <div className="space-y-2">
                  <div className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--status-nominal)' }}>
                    Delivered Local Research Workstation
                  </div>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    OptiAlign delivers an offline-capable synthetic optical simulation bench,
                    label-blind evidence grading, reproducible benchmarking, A4 traceability reports,
                    and Argon2id role-based local access.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="font-mono-tech text-[12px] uppercase" style={{ color: 'var(--status-warning)' }}>
                    Explicit Boundaries
                  </div>
                  <p style={{ color: 'var(--text-secondary)' }}>
                    SYNTHETIC SIMULATION — NOT FIELD VALIDATED. Laboratory validation with physical
                    fast-steering mirrors, QPD acquisition sensors, and atmospheric testbeds remains
                    planned future engineering work.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Bottom Slide Controls Bar */}
      <footer
        className="px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <div className="sm:hidden font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          SLIDE {currentSlide.num} / 06 · {currentSlide.label.toUpperCase()}
        </div>
        <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
          {SLIDES.map((s, idx) => {
            const active = idx === slideIdx;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIdx(idx)}
                className="font-mono-tech px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150"
                style={{
                  borderRadius: '4px',
                  backgroundColor: active ? 'var(--accent-cyan-dim)' : 'var(--surface-secondary)',
                  color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                  border: active
                    ? '1px solid var(--accent-cyan-border)'
                    : '1px solid var(--border-subtle)',
                }}
              >
                {s.num} · {s.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="default"
            disabled={slideIdx === 0}
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
            aria-label="Previous section"
          >
            <ChevronLeft size={14} />
            <span>Previous</span>
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={slideIdx === SLIDES.length - 1}
            onClick={() => setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1))}
            aria-label="Next section"
          >
            <span>Next</span>
            <ChevronRight size={14} />
          </Button>
        </div>
      </footer>
    </div>
  );
};
