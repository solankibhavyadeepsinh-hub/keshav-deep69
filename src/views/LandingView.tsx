import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Lock,
  Menu,
  Presentation,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { HeroOpticalDiagram } from '../components/landing/HeroOpticalDiagram';
import { ProductShowcase } from '../components/landing/ProductShowcase';
import { SignatureDemoPanel } from '../components/landing/SignatureDemoPanel';
import { Button } from '../components/ui/Button';
import { OptiAlignLogo } from '../components/ui/OptiAlignLogo';
import { useWorkspace } from '../state/WorkspaceContext';

interface StoryStep {
  num: string;
  title: string;
  subtitle: string;
  body: string;
  calloutA: string;
  calloutB: string;
  accent: string;
  plateMode: 'observation' | 'uncertainty' | 'recommendation' | 'evidence';
}

const STORY_STEPS: StoryStep[] = [
  {
    num: '01',
    title: '01 — The Observation',
    subtitle: 'Scalar signal drops look identical on a single power meter.',
    body: 'When received optical brightness falls from 92% to 44%, a power-only sensor cannot distinguish atmospheric attenuation from mechanical pointing drift or partial beam clipping.',
    calloutA: 'INPUT: Rx Brightness = 44.0%',
    calloutB: 'AMBIGUITY: Attenuation vs. Axis Shift',
    accent: '#E3AF64',
    plateMode: 'observation',
  },
  {
    num: '02',
    title: '02 — The Uncertainty',
    subtitle: 'Unavailable or conflicting sensors invert the risk profile.',
    body: 'Actuating a fast-steering mirror without corroborated receiver marker telemetry risks driving an aligned link off-axis. OptiAlign separates missing data, obstruction, and conflicting channels before any advisory output.',
    calloutA: 'STATE CHECK: Availability & Consistency',
    calloutB: 'GUARDRAIL: Reject Unverified Actuation',
    accent: '#E07878',
    plateMode: 'uncertainty',
  },
  {
    num: '03',
    title: '03 — The Recommendation',
    subtitle: 'Transparent rules map evidence into five explicit operating states.',
    body: 'Label-blind deterministic logic outputs HOLD, CORRECTION SUGGESTED, INSPECT, NO DATA, or VERIFY strictly from observed physical geometry and bounds validation—never hidden ground-truth tags.',
    calloutA: 'OUTPUT STATES: 5 Explicit Classifications',
    calloutB: 'ISOLATION: Scenario Labels Excluded',
    accent: '#61C8D5',
    plateMode: 'recommendation',
  },
  {
    num: '04',
    title: '04 — The Evidence',
    subtitle: 'Qualitative grading replaces fabricated confidence scores.',
    body: 'Instead of emitting invented probability percentages, each decision records whether supporting observations represent Sufficient evidence, Limited evidence, Conflicting observations, or Insufficient data.',
    calloutA: 'PROVENANCE: Synthetic Traceability',
    calloutB: 'INTEGRITY: Zero Fabricated Percentages',
    accent: '#72C6A1',
    plateMode: 'evidence',
  },
];

export const LandingView: React.FC = () => {
  const {
    appVersion,
    authMode,
    currentUser,
    benchmarkHistory,
    openWorkspaceSurface,
    openPresentationSurface,
  } = useWorkspace();

  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);

  const activeStory = STORY_STEPS[activeStepIdx];
  const isDemoOnly = import.meta.env.VITE_DEMO_ONLY === 'true';
  const latestAuthorizedBenchmark =
    !isDemoOnly && authMode === 'authenticated' && benchmarkHistory.length > 0
      ? benchmarkHistory[0]
      : null;

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Minimal Navigation Bar */}
      <header
        className="sticky top-0 z-30 shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('overview');
            }}
            className="focus:outline-none"
          >
            <OptiAlignLogo subtitle="RESEARCH" />
          </a>

          <nav aria-label="Landing sections" className="hidden md:flex items-center gap-4 lg:gap-6 text-[12.5px] whitespace-nowrap">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'technology', label: 'Technology' },
              { id: 'demo', label: 'Interactive Demo' },
              { id: 'research', label: 'Research' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="cursor-pointer whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[#E6EBEF]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2 shrink-0 whitespace-nowrap">
            <Button
              size="sm"
              variant="default"
              onClick={() => openPresentationSurface('landing')}
            >
              <Presentation size={13} strokeWidth={1.75} />
              <span>Presentation</span>
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={isDemoOnly ? () => scrollToSection('demo') : openWorkspaceSurface}
            >
              <span>{isDemoOnly ? 'Try Live Demo' : 'Open Workspace'}</span>
              <ArrowRight size={13} strokeWidth={1.75} />
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden inline-flex items-center justify-center w-8 h-8 cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="md:hidden px-4 py-3 space-y-3"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div
              className="divide-y divide-[#303941] text-[12.5px]"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              {[
                { id: 'overview', label: 'Overview' },
                { id: 'technology', label: 'Technology' },
                { id: 'demo', label: 'Interactive Demo' },
                { id: 'research', label: 'Research' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="w-full text-left px-3 py-2 cursor-pointer hover:bg-[#20272E]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                size="sm"
                variant="default"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openPresentationSurface('landing');
                }}
                className="justify-center"
              >
                <Presentation size={13} />
                <span>Presentation</span>
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (isDemoOnly) {
                    scrollToSection('demo');
                  } else {
                    openWorkspaceSurface();
                  }
                }}
                className="justify-center"
              >
                <span>{isDemoOnly ? 'Try Live Demo' : 'Open Workspace'}</span>
                <ArrowRight size={13} />
              </Button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* 3. SIGNATURE ASYMMETRIC HERO SECTION */}
        <section
          id="overview"
          className="scroll-mt-16"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div
                className="font-mono-tech inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.14em]"
                style={{ color: 'var(--accent-cyan)' }}
              >
                <span
                  className="w-2 h-2"
                  style={{ backgroundColor: 'var(--accent-cyan)', borderRadius: '1px' }}
                />
                <span>FREE SPACE OPTICS / RESEARCH PLATFORM</span>
              </div>

              <h1
                className="text-[32px] sm:text-[40px] lg:text-[44px] font-semibold tracking-tight leading-[1.1]"
                style={{ color: 'var(--text-primary)' }}
              >
                Same Signal Drop.
                <br />
                Different Decisions.
              </h1>

              <p
                className="text-[14.5px] sm:text-[15.5px] leading-relaxed max-w-xl"
                style={{ color: 'var(--text-secondary)' }}
              >
                An interactive research platform for exploring optical alignment, uncertainty and
                communication reliability through reproducible simulations.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button size="md" variant="primary" onClick={() => scrollToSection('demo')}>
                  <span>Explore Simulation</span>
                  <ArrowRight size={14} strokeWidth={1.75} />
                </Button>
                <Button size="md" variant="default" onClick={() => scrollToSection('research')}>
                  <span>View Research</span>
                </Button>
              </div>

              <div
                className="pt-4 grid grid-cols-3 gap-4 text-[11px]"
                style={{ borderTop: '1px solid var(--border-subtle)' }}
              >
                <div>
                  <div className="font-mono-tech uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Dataset Mode
                  </div>
                  <div className="font-mono-tech mt-0.5 font-medium" style={{ color: 'var(--status-warning)' }}>
                    SYNTHETIC ONLY
                  </div>
                </div>
                <div>
                  <div className="font-mono-tech uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Architecture
                  </div>
                  <div className="font-mono-tech mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                    LOCAL-FIRST
                  </div>
                </div>
                <div>
                  <div className="font-mono-tech uppercase" style={{ color: 'var(--text-secondary)' }}>
                    Hardware Link
                  </div>
                  <div className="font-mono-tech mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                    UNCONNECTED
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <HeroOpticalDiagram />
            </div>
          </div>
        </section>

        {/* 4. INTERACTIVE STORYTELLING (01 - 04) */}
        <section
          id="technology"
          className="scroll-mt-16"
          style={{
            backgroundColor: 'var(--surface-primary)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="font-mono-tech text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  DECISION ARCHITECTURE
                </div>
                <h2 className="text-[24px] sm:text-[28px] font-semibold mt-1">
                  From Ambiguous Signal Loss to Explicit Evidence Grading
                </h2>
              </div>
              <span className="font-mono-tech text-[11px]" style={{ color: 'var(--text-muted)' }}>
                SELECT STAGE 01–04 TO INSPECT MECHANISM
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Four Ordered Editorial Steps */}
              <div className="lg:col-span-6 divide-y divide-[#303941]" style={{ border: '1px solid var(--border-subtle)', borderRadius: '6px' }}>
                {STORY_STEPS.map((step, idx) => {
                  const selected = idx === activeStepIdx;
                  return (
                    <button
                      key={step.num}
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      className="w-full text-left p-4 sm:p-5 cursor-pointer transition-colors duration-150 block"
                      style={{
                        backgroundColor: selected ? 'var(--surface-elevated)' : 'var(--bg-app)',
                        borderLeft: selected ? `3px solid ${step.accent}` : '3px solid transparent',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-mono-tech text-[12px] font-semibold tracking-wider"
                          style={{ color: selected ? step.accent : 'var(--text-primary)' }}
                        >
                          {step.title}
                        </span>
                        <span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          STAGE {step.num}
                        </span>
                      </div>
                      <div className="text-[13.5px] font-medium mt-1" style={{ color: 'var(--text-primary)' }}>
                        {step.subtitle}
                      </div>
                      <p className="text-[12.5px] mt-1.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {step.body}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Technical SVG Stage Plate */}
              <div
                className="lg:col-span-6 lg:sticky lg:top-20"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '6px',
                }}
              >
                <div
                  className="px-4 py-2.5 flex items-center justify-between"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    borderBottom: '1px solid var(--border-subtle)',
                  }}
                >
                  <span className="font-mono-tech text-[11px] uppercase" style={{ color: activeStory.accent }}>
                    PLATE {activeStory.num} · {activeStory.title}
                  </span>
                  <span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    SYNTHETIC TRACE
                  </span>
                </div>

                <div className="p-4">
                  <svg
                    viewBox="0 0 520 250"
                    className="w-full h-auto block"
                    role="img"
                    aria-label={`${activeStory.title} technical schematic`}
                  >
                    <rect x="0" y="0" width="520" height="250" fill="#0D1115" />
                    <line x1="28" y1="212" x2="492" y2="212" stroke="#303941" strokeWidth="1" />

                    {/* Stage pipeline nodes */}
                    {['01 OBS', '02 UNCERT', '03 RULE', '04 EVID'].map((label, nIdx) => {
                      const cx = 76 + nIdx * 122;
                      const isCurrent = nIdx === activeStepIdx;
                      const isPast = nIdx < activeStepIdx;
                      const stroke = isCurrent
                        ? activeStory.accent
                        : isPast
                          ? '#72C6A1'
                          : '#303941';
                      return (
                        <g key={label}>
                          {nIdx < 3 && (
                            <line
                              x1={cx + 38}
                              y1="62"
                              x2={cx + 84}
                              y2="62"
                              stroke={isPast ? '#72C6A1' : '#303941'}
                              strokeWidth="1.5"
                            />
                          )}
                          <rect
                            x={cx - 38}
                            y="38"
                            width="76"
                            height="48"
                            rx="4"
                            fill={isCurrent ? '#1A2026' : '#14191E'}
                            stroke={stroke}
                            strokeWidth={isCurrent ? '1.5' : '1'}
                          />
                          <text
                            x={cx}
                            y="66"
                            textAnchor="middle"
                            fill={isCurrent ? '#E6EBEF' : '#A1ADB7'}
                            fontSize="10"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}

                    {/* Stage-specific signal & rule geometry */}
                    <rect
                      x="38"
                      y="112"
                      width="444"
                      height="82"
                      rx="4"
                      fill="#14191E"
                      stroke="#303941"
                      strokeWidth="1"
                    />
                    <text
                      x="54"
                      y="136"
                      fill={activeStory.accent}
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {activeStory.calloutA}
                    </text>
                    <text
                      x="54"
                      y="158"
                      fill="#E6EBEF"
                      fontSize="11"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {activeStory.calloutB}
                    </text>
                    <text
                      x="54"
                      y="180"
                      fill="#76838F"
                      fontSize="10"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      VERIFICATION POLICY: SYNTHETIC RULES ONLY · ZERO HIDDEN LABELS
                    </text>
                  </svg>
                </div>

                <div
                  className="px-4 py-3 text-[12px]"
                  style={{
                    borderTop: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {activeStory.body}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. SIGNATURE INTERACTIVE DEMO */}
        <section
          id="demo"
          className="scroll-mt-16"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="font-mono-tech text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  INTERACTIVE SIMULATION DEMONSTRATOR
                </div>
                <h2 className="text-[24px] sm:text-[28px] font-semibold mt-1">
                  One Observation. Multiple Explanations.
                </h2>
                <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                  Explore how OptiAlign&apos;s live synthetic decision engine evaluates reduced
                  brightness, displaced marker telemetry, missing observations, and conflicting
                  inputs without accessing stored user experiments.
                </p>
              </div>
            </div>

            <SignatureDemoPanel />
          </div>
        </section>

        {/* 6. RESEARCH AND EVIDENCE SECTION */}
        <section
          id="research"
          className="scroll-mt-16"
          style={{
            backgroundColor: 'var(--surface-primary)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-8">
            <div>
              <div className="font-mono-tech text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                RESEARCH METHODOLOGY &amp; BOUNDARIES
              </div>
              <h2 className="text-[24px] sm:text-[28px] font-semibold mt-1">
                Research Design, Limitations &amp; Validation Roadmap
              </h2>
            </div>

            {/* Structured Comparison Grid (Borders, not glossy cards) */}
            <div
              className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#303941]"
              style={{
                backgroundColor: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
              }}
            >
              <div className="p-5 space-y-2">
                <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
                  Research Objective
                </div>
                <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Investigate whether separating channel attenuation, beam obstruction, and angular
                  marker displacement in FSO decision logic reduces premature steering commands during
                  ambiguous signal drops.
                </p>
              </div>

              <div className="p-5 space-y-2">
                <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--status-warning)' }}>
                  Existing Baseline vs. Proposed Method
                </div>
                <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>Baseline (Method A):</strong>{' '}
                  triggers correction whenever scalar brightness falls below threshold.{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>OptiAlign (Method B, live default V2.2-65):</strong>{' '}
                  requires non-conflicting marker observation, brightness safety floor, and validity checks before suggesting
                  mirror trim. Legacy Phase 4 benchmarks retain <code className="font-mono-tech">optialign-rules-v0.4.0</code> attribution.
                </p>
              </div>

              <div className="p-5 space-y-2">
                <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--status-nominal)' }}>
                  Synthetic Benchmark Methodology
                </div>
                <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Seeded pseudo-random batches feed identical synthetic frames to Method A and
                  Method B while keeping ground-truth scenario tags isolated, reporting exact
                  numerator/denominator rates or N/A on zero denominators.
                </p>
              </div>
            </div>

            {/* Concise 7-Part Research Methodology Matrix */}
            <div
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden"
              style={{
                backgroundColor: 'var(--border-subtle)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
              }}
            >
              {[
                {
                  title: '01 · Research Question',
                  text: 'Can gating mirror steering on corroborated marker displacement rather than scalar brightness alone reduce unwarranted commands during ambiguous FSO drops?',
                },
                {
                  title: '02 · Synthetic Dataset Generation',
                  text: 'Deterministic 0.2 s simulator modeling 5 scenarios (attenuation, axis shift, occlusion, missing stream, nominal hold) plus seeded PRNG variation.',
                },
                {
                  title: '03 · Baseline Definition',
                  text: 'Method A triggers CORRECTION SUGGESTED whenever received relative brightness falls below 55%, emitting NO DATA only when missing.',
                },
                {
                  title: '04 · Evaluation Methodology',
                  text: 'Label-blind parallel execution of Method A and Method B reporting valid-only denominators, excluded strata, and Disagreements & Uncertainty cases.',
                },
                {
                  title: '05 · Limitations',
                  text: 'Synthetic optical equations only; excludes atmospheric phase-screen physics, closed-loop DAC quantization, and real hardware noise floors.',
                },
                {
                  title: '06 · Reproducibility',
                  text: 'Every run logs benchmark seed, explicit rule version (legacy optialign-rules-v0.4.0 for frozen Phase 4 benchmarks; optialign-rules-v2.2.0-exp for default live V2.2-65), dataset provenance, and immutable SQLite snapshot records.',
                },
                {
                  title: '07 · Future Lab Validation Requirements',
                  text: 'Calibrated QPD linearity characterization, FSM step-response testing, and controlled attenuation cell trials before physical link testing.',
                },
              ].map((m) => (
                <div key={m.title} className="p-4 space-y-1.5" style={{ backgroundColor: 'var(--bg-app)' }}>
                  <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
                    {m.title}
                  </div>
                  <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {m.text}
                  </p>
                </div>
              ))}
              <div className="p-4 space-y-1.5" style={{ backgroundColor: 'var(--surface-secondary)' }}>
                <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--status-warning)' }}>
                  Non-Claim Policy
                </div>
                <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  No external field measurements, hardware certifications, or universal accuracy claims are made.
                </p>
              </div>
            </div>

            {/* Limitations & Future Laboratory Validation (Unified Hairline Split) */}
            <div
              className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#303941]"
              style={{
                backgroundColor: 'var(--bg-app)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '6px',
              }}
            >
              <div className="p-5 space-y-3">
                <div className="font-mono-tech text-[11px] uppercase tracking-wider" style={{ color: 'var(--status-warning)' }}>
                  Current Scope &amp; Technical Limitations
                </div>
                <ul className="space-y-2 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                  <li>• All observations, dynamics, and diagnostics are generated from educational synthetic models.</li>
                  <li>• Physical optical bench drivers (FSM DAC, QPD acquisition) and closed-loop hardware timing are not connected.</li>
                  <li>• Local SQLite workstation authentication uses HTTP on <code className="font-mono-tech">127.0.0.1</code> without external TLS or hardware security certification.</li>
                </ul>
              </div>

              <div className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[11px] uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
                    Authorized Stored Benchmark Evidence
                  </span>
                  <ShieldCheck size={14} style={{ color: latestAuthorizedBenchmark ? 'var(--status-nominal)' : 'var(--text-secondary)' }} />
                </div>

                {latestAuthorizedBenchmark ? (
                  <div className="space-y-2 text-[12px]">
                    <div className="font-mono-tech text-[11px]" style={{ color: 'var(--text-primary)' }}>
                      Latest Authorized Run: {latestAuthorizedBenchmark.id} (seed{' '}
                      {latestAuthorizedBenchmark.seed}, n={latestAuthorizedBenchmark.totalExperiments})
                    </div>
                    <div className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                      Executed {latestAuthorizedBenchmark.executedAtIso.slice(0, 19)}Z under{' '}
                      <code className="font-mono-tech">{latestAuthorizedBenchmark.ruleVersion}</code>.
                      Open Benchmark Lab inside Workspace to inspect full numerator/denominator failure breakdown.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    <div className="flex items-center gap-1.5 font-mono-tech text-[11px]" style={{ color: 'var(--text-primary)' }}>
                      <Lock size={12} />
                      <span>
                        {authMode === 'authenticated'
                          ? 'No benchmark runs have been stored in SQLite yet (signed in as ' + (currentUser?.username ?? 'user') + ').'
                          : 'Stored SQLite benchmark records are protected and omitted from public view.'}
                      </span>
                    </div>
                    <p>
                      Future validation requires optical bench characterization, calibrated turbulence
                      cells, and controlled sensor drop tests. No field metrics are fabricated here.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 7. PRODUCT SHOWCASE */}
        <section
          id="showcase"
          className="scroll-mt-16"
          style={{ borderBottom: '1px solid var(--border-subtle)' }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="font-mono-tech text-[11px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent-cyan)' }}>
                  AUTHENTIC INSTRUMENT WORKBENCH
                </div>
                <h2 className="text-[24px] sm:text-[28px] font-semibold mt-1">
                  Product Showcase — Implemented Engineering Modules
                </h2>
                <p className="text-[13px] mt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                  Rendered directly from OptiAlign&apos;s production components using public
                  educational presets. Opening the full workspace enforces local session security.
                </p>
              </div>
            </div>

            <ProductShowcase
              onOpenWorkspace={isDemoOnly ? () => scrollToSection('demo') : openWorkspaceSurface}
              demoOnly={isDemoOnly}
            />
          </div>
        </section>
      </main>

      {/* 9. FOOTER */}
      <footer
        className="shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 text-[12px]">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="space-y-2">
              <OptiAlignLogo compact subtitle="FSO RESEARCH" />
              <div className="font-mono-tech text-[10.5px] whitespace-nowrap" style={{ color: 'var(--status-warning)' }}>
                PROTOTYPE · {appVersion}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Documentation
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>
                Architecture specifications, design tokens, and local-first FastAPI/SQLite setup instructions ship in repository documentation.
              </p>
              <button
                type="button"
                onClick={() => setDocsOpen((v) => !v)}
                className="inline-flex items-center gap-1 font-mono-tech text-[11px] cursor-pointer hover:underline"
                style={{ color: 'var(--accent-cyan)' }}
              >
                <BookOpen size={12} />
                <span>{docsOpen ? 'Hide Technical Notes' : 'Read Runtime Summary'}</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Privacy &amp; Local Storage
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>
                Runs locally on <code className="font-mono-tech">127.0.0.1</code> with bundled fonts and SQLite storage. No cloud analytics, third-party trackers, or remote telemetry transmission.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--status-warning)' }}>
                Synthetic Data Disclaimer
              </div>
              <p style={{ color: 'var(--text-secondary)' }}>
                SYNTHETIC SIMULATION — NOT FIELD VALIDATED. Outputs are deterministic educational demonstrations and must not be interpreted as physical hardware test results.
              </p>
            </div>
          </div>

          {docsOpen && (
            <div
              className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#303941] text-[11.5px]"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="p-4">
                <div className="font-mono-tech font-semibold flex items-center gap-1.5 mb-1">
                  <Terminal size={12} style={{ color: 'var(--accent-cyan)' }} />
                  <span>Local Stack Startup</span>
                </div>
                <p style={{ color: 'var(--text-secondary)' }}>
                  Run <code className="font-mono-tech">npm run dev:all</code> to start FastAPI (port 8000) and Vite (port 5173) together without external cloud dependencies.
                </p>
              </div>
              <div className="p-4">
                <div className="font-mono-tech font-semibold mb-1">Role-Based Access Control</div>
                <p style={{ color: 'var(--text-secondary)' }}>
                  First-run setup creates an Argon2id Operator account. Optional Reviewer sessions enforce read-only inspection across backend APIs and UI views.
                </p>
              </div>
              <div className="p-4">
                <div className="font-mono-tech font-semibold mb-1">Offline Compatibility</div>
                <p style={{ color: 'var(--text-secondary)' }}>
                  IBM Plex Sans/Mono assets are bundled locally via Fontsource; browser local storage preserves offline runs cleanly without masquerading as live SQLite data.
                </p>
              </div>
            </div>
          )}

          <div
            className="pt-4 flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10.5px]"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <span>OPTIALIGN · AUTOMATIC OPTICAL AXIS ALIGNMENT SIMULATION WORKSPACE</span>
            <span>
              {appVersion} · {isDemoOnly ? 'PUBLIC SYNTHETIC DEMO (NO BACKEND)' : 'SYNTHETIC EDUCATIONAL DATA ONLY'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
