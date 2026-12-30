import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Download,
  Eye,
  FileText,
  Play,
  RefreshCw,
  Search,
  Shuffle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { downloadBenchmarkPdfBlobApi } from '../api/optialignApi';
import { OpticalBenchCanvas } from '../components/optical/OpticalBenchCanvas';
import { Button } from '../components/ui/Button';
import { DecisionStateBadge, EvidenceStateBadge } from '../components/ui/DecisionBadges';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { SectionHeader } from '../components/ui/SectionHeader';
import { useWorkspace } from '../state/WorkspaceContext';
import {
  BenchmarkCase,
  BenchmarkMode,
  exportBenchmarkCsv,
  exportBenchmarkJson,
  formatBenchmarkExportSlug,
  runBenchmarkSuite,
} from '../utils/benchmarkEngine';
import { renderClientBenchmarkPdf } from '../utils/benchmarkPdfGenerator';

type BenchmarkTab = 'compare' | 'metrics' | 'failures' | 'table';
type ReportingScope = 'all' | 'unique';

function parseSeedSpec(raw: string, fallbackSeed: number): number[] {
  const tokens = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const out: number[] = [];
  for (const tok of tokens) {
    const rangeMatch = tok.match(/^(\d{1,7})\s*-\s*(\d{1,7})$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const lo = Math.min(a, b);
      const hi = Math.min(Math.max(a, b), lo + 19);
      for (let s = lo; s <= hi; s++) {
        if (!out.includes(s)) out.push(s);
      }
      continue;
    }
    const single = Number(tok);
    if (Number.isInteger(single) && single > 0 && !out.includes(single)) {
      out.push(single);
    }
  }
  return out.length > 0 ? out : [fallbackSeed];
}

export const BenchmarkView: React.FC = () => {
  const {
    activeProject,
    experiments,
    activeExperiment,
    selectExperiment,
    selectScenario,
    replayFromTime,
    backendStatus,
    benchmarkHistory,
    saveBenchmarkResult,
  } = useWorkspace();

  const [mode, setMode] = useState<BenchmarkMode>('batch');
  const [seed, setSeed] = useState<number>(2026);
  const [seedSpec, setSeedSpec] = useState<string>('2026-2030');
  const [reportingScope, setReportingScope] = useState<ReportingScope>('all');
  const [batchSize, setBatchSize] = useState<number>(15);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    experiments.slice(0, 3).map((e) => e.id),
  );
  const [activeTab, setActiveTab] = useState<BenchmarkTab>('compare');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState<'all' | 'disagree' | 'failures' | 'unique' | 'duplicates'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [runCounter, setRunCounter] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const parsedSeeds = useMemo(
    () => (mode === 'multi-seed' ? parseSeedSpec(seedSpec, seed) : undefined),
    [mode, seed, seedSpec],
  );

  const result = useMemo(() => {
    void runCounter;
    return runBenchmarkSuite(
      {
        mode,
        seed,
        seeds: parsedSeeds,
        batchSize,
        selectedExperimentIds:
          selectedIds.length > 0 ? selectedIds : [activeExperiment.id],
      },
      experiments,
      activeProject,
    );
  }, [activeExperiment.id, activeProject, batchSize, experiments, mode, parsedSeeds, runCounter, seed, selectedIds]);

  const activeView = useMemo(
    () => (reportingScope === 'unique' ? result.uniqueOnlyView : result.allExecutedView),
    [reportingScope, result],
  );

  const activeCase: BenchmarkCase = useMemo(() => {
    if (selectedCaseId) {
      const found = result.cases.find((c) => c.caseId === selectedCaseId);
      if (found) return found;
    }
    return result.failureCases[0] ?? result.cases[0];
  }, [result.cases, result.failureCases, selectedCaseId]);

  const filteredTableCases = useMemo(() => {
    return result.cases.filter((c) => {
      if (tableFilter === 'disagree' && !c.methodsDisagree) return false;
      if (tableFilter === 'failures' && !c.isFailureOrUncertain) return false;
      if (tableFilter === 'unique' && c.isDuplicateObservation) return false;
      if (tableFilter === 'duplicates' && !c.isDuplicateObservation) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.caseId.toLowerCase().includes(q) ||
        c.canonicalFrameHash.toLowerCase().includes(q) ||
        c.scenarioLabel.toLowerCase().includes(q) ||
        c.methodA.decisionState.toLowerCase().includes(q) ||
        c.methodB.decisionState.toLowerCase().includes(q)
      );
    });
  }, [result.cases, searchQuery, tableFilter]);

  const comparisonChartData = useMemo(
    () => [
      {
        metric: 'False Correction (%)',
        methodA: activeView.methodA.falseCorrectionRate.percent ?? 0,
        methodB: activeView.methodB.falseCorrectionRate.percent ?? 0,
        labelA: activeView.methodA.falseCorrectionRate.display,
        labelB: activeView.methodB.falseCorrectionRate.display,
      },
      {
        metric: 'Missed Shift (%)',
        methodA: activeView.methodA.missedShiftRate.percent ?? 0,
        methodB: activeView.methodB.missedShiftRate.percent ?? 0,
        labelA: activeView.methodA.missedShiftRate.display,
        labelB: activeView.methodB.missedShiftRate.display,
      },
      {
        metric: 'Expected Agreement (%)',
        methodA: activeView.methodA.exactMatchRate.percent ?? 0,
        methodB: activeView.methodB.exactMatchRate.percent ?? 0,
        labelA: activeView.methodA.exactMatchRate.display,
        labelB: activeView.methodB.exactMatchRate.display,
      },
    ],
    [activeView],
  );

  const handleToggleExpId = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleReplayCase = (c: BenchmarkCase) => {
    const existing = experiments.find((e) => e.id === c.experimentId);
    if (existing) {
      selectExperiment(existing.id, 'inspect');
    } else {
      selectScenario(c.scenario);
    }
    replayFromTime(c.timestampSec);
  };

  const handleDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    setPdfError(null);
    setPdfBusy(true);
    const filename = `${result.runId.toLowerCase()}.pdf`;
    try {
      let blob: Blob;
      if (backendStatus === 'connected') {
        blob = await downloadBenchmarkPdfBlobApi(result);
      } else {
        const bytes = renderClientBenchmarkPdf(result);
        const buf = new ArrayBuffer(bytes.byteLength);
        new Uint8Array(buf).set(bytes);
        blob = new Blob([buf], { type: 'application/pdf' });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPdfError(`Benchmark PDF export failed: ${(err as Error).message}`);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
      {/* Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Comparative Analysis &amp; Synthetic Benchmark Lab
            </h1>
            <span
              className="font-mono-tech inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase"
              style={{
                backgroundColor: 'var(--status-warning-dim)',
                color: 'var(--status-warning)',
                border: '1px solid var(--status-warning-border)',
                borderRadius: '4px',
              }}
            >
              SYNTHETIC BENCHMARK
            </span>
            <ProvenanceTag provenance="simulated-input" compact />
          </div>
          <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Side-by-side comparison of Method A (Simple Brightness Baseline) vs. Method B (OptiAlign Evidence-Guided) on identical label-blind synthetic inputs. Simulated benchmark only — not real-world validation.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              setRunCounter((n) => n + 1);
            }}
          >
            <RefreshCw size={13} />
            <span>Run Benchmark</span>
          </Button>
          {backendStatus === 'connected' && (
            <Button
              size="sm"
              variant="default"
              onClick={() => void saveBenchmarkResult(result)}
              title="Persist executed benchmark metrics and failure cases to SQLite"
            >
              <span>Save Run to DB</span>
            </Button>
          )}
          <Button
            size="sm"
            variant="default"
            onClick={() =>
              handleDownload(
                exportBenchmarkCsv(result),
                `optialign-benchmark-${formatBenchmarkExportSlug(result)}.csv`,
                'text/csv;charset=utf-8;',
              )
            }
          >
            <Download size={13} />
            <span>Export CSV</span>
          </Button>
          <Button
            size="sm"
            variant="default"
            onClick={() =>
              handleDownload(
                exportBenchmarkJson(result),
                `optialign-benchmark-${formatBenchmarkExportSlug(result)}.json`,
                'application/json',
              )
            }
          >
            <Download size={13} />
            <span>Export JSON</span>
          </Button>
          <Button
            size="sm"
            variant="default"
            disabled={pdfBusy}
            onClick={() => void handleExportPdf()}
            title={`Export A4 PDF for exact executed run ${result.runId}`}
          >
            <FileText size={13} />
            <span>{pdfBusy ? 'Exporting PDF...' : 'Export PDF'}</span>
          </Button>
        </div>
      </div>

      {pdfError && (
        <div
          className="px-4 py-2 text-[11.5px] shrink-0"
          style={{
            backgroundColor: 'var(--status-error-dim)',
            borderBottom: '1px solid var(--status-error-border)',
            color: 'var(--status-error)',
          }}
        >
          {pdfError}
        </div>
      )}

      {/* Benchmark Configuration Strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 shrink-0 text-[12px]"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Mode</span>
            <select
              aria-label="Benchmark evaluation mode"
              value={mode}
              onChange={(e) => {
                const nextMode = e.target.value as BenchmarkMode;
                setMode(nextMode);
                if (nextMode === 'multi-seed') {
                  setBatchSize(25);
                }
                setSelectedCaseId(null);
              }}
              className="h-7 px-2 text-[11.5px] font-mono-tech cursor-pointer"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <option value="batch">Reproducible Single-Seed Batch</option>
              <option value="multi-seed">Reproducible Multi-Seed Batch (2026–2030)</option>
              <option value="randomized-blind">Randomized Blind Evaluation</option>
              <option value="single">Single Experiment</option>
              <option value="multi">Multiple Experiments</option>
            </select>
          </label>

          {mode === 'multi-seed' && (
            <>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Seeds</span>
                <input
                  aria-label="Multi-seed range or list"
                  type="text"
                  value={seedSpec}
                  onChange={(e) => setSeedSpec(e.target.value)}
                  placeholder="2026-2030"
                  className="font-mono-tech w-28 h-7 px-2 text-[11.5px]"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Cases / Seed</span>
                <select
                  aria-label="Cases per seed"
                  value={batchSize}
                  onChange={(e) => setBatchSize(Number(e.target.value))}
                  className="h-7 px-2 text-[11.5px] font-mono-tech cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <option value={8}>8</option>
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                </select>
              </label>
            </>
          )}

          {(mode === 'batch' || mode === 'randomized-blind') && (
            <>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Seed</span>
                <input
                  aria-label="Benchmark random seed"
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value) || 1)}
                  className="font-mono-tech w-20 h-7 px-2 text-[11.5px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </label>
              <Button
                size="xs"
                variant="default"
                onClick={() => setSeed(Math.floor(1000 + Math.random() * 8999))}
                title="Generate new reproducible seed"
              >
                <Shuffle size={11} />
                <span>New Seed</span>
              </Button>
              <label className="inline-flex items-center gap-1.5">
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>Cases</span>
                <select
                  aria-label="Benchmark batch size"
                  value={batchSize}
                  onChange={(e) => setBatchSize(Number(e.target.value))}
                  className="h-7 px-2 text-[11.5px] font-mono-tech cursor-pointer"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <option value={8}>8</option>
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                </select>
              </label>
            </>
          )}

          {mode === 'single' && (
            <select
              aria-label="Select single experiment"
              value={selectedIds[0] ?? activeExperiment.id}
              onChange={(e) => setSelectedIds([e.target.value])}
              className="h-7 px-2 text-[11.5px] max-w-xs"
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
          )}

          {mode === 'multi' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {experiments.map((e) => {
                const checked = selectedIds.includes(e.id);
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => handleToggleExpId(e.id)}
                    className="font-mono-tech h-6 px-2 text-[10.5px] cursor-pointer"
                    style={{
                      borderRadius: '4px',
                      backgroundColor: checked ? 'var(--accent-cyan-dim)' : 'var(--surface-primary)',
                      color: checked ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                      border: checked ? '1px solid var(--accent-cyan-border)' : '1px solid var(--border-subtle)',
                    }}
                  >
                    {e.id}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="font-mono-tech text-[10.5px] flex items-center gap-3 flex-wrap" style={{ color: 'var(--text-muted)' }}>
          <span>SEEDS: {result.seedCount}</span>
          <span>CASES: {result.deduplication.totalExecutedCases}</span>
          <span>UNIQUE FRAMES: {result.deduplication.uniqueObservationFrames}</span>
          <span>REPEATED: {result.deduplication.repeatedObservations}</span>
          <span>DISAGREEMENTS &amp; UNCERTAINTY: {result.failureCases.length}</span>
          <span>DB HISTORY: {benchmarkHistory.length}</span>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        className="flex items-center gap-1 px-4 py-1.5 shrink-0 overflow-x-auto"
        role="tablist"
        aria-label="Benchmark workspace sections"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        {(
          [
            { id: 'compare', label: 'Side-by-Side Comparison' },
            { id: 'metrics', label: 'Metrics & Charts' },
            { id: 'failures', label: `Disagreements & Uncertainty (${result.failureCases.length})` },
            { id: 'table', label: `Experiment Table (${result.cases.length})` },
          ] as { id: BenchmarkTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className="h-7 px-3 text-[11.5px] font-medium cursor-pointer whitespace-nowrap"
              style={{
                borderRadius: '4px',
                backgroundColor: active ? 'var(--surface-active)' : 'transparent',
                color: active ? 'var(--accent-cyan)' : 'var(--text-secondary)',
                border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SIDE-BY-SIDE COMPARISON */}
      {activeTab === 'compare' && activeCase && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Case Selector Bar */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 shrink-0"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Inspected Case:
              </span>
              <select
                aria-label="Select benchmark case to compare"
                value={activeCase.caseId}
                onChange={(e) => setSelectedCaseId(e.target.value)}
                className="font-mono-tech h-7 px-2 text-[11px]"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                {result.cases.map((c) => (
                  <option key={c.caseId} value={c.caseId}>
                    {c.caseId} · T={c.timestampSec.toFixed(1)}s · {mode === 'randomized-blind' ? c.experimentName : c.scenarioLabel}
                    {c.methodsDisagree ? ' [DISAGREE]' : ''}
                  </option>
                ))}
              </select>
              <span className="font-mono-tech text-[11px]" style={{ color: 'var(--accent-cyan)' }}>
                T = {activeCase.timestampSec.toFixed(1)} s
              </span>
            </div>

            <Button size="xs" variant="default" onClick={() => handleReplayCase(activeCase)}>
              <Play size={11} />
              <span>Replay Case</span>
            </Button>
          </div>

          {/* Identical Synthetic Inputs Strip + Optical Preview */}
          <div
            className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] shrink-0"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <div className="h-[240px] overflow-hidden" style={{ borderRight: '1px solid var(--border-subtle)' }}>
              <OpticalBenchCanvas
                project={activeProject}
                frame={activeCase.frame}
                controlLoopEnabled={true}
                compactMode
                headerLabel={`IDENTICAL SYNTHETIC INPUT · ${activeCase.caseId} @ ${activeCase.timestampSec.toFixed(1)} s`}
              />
            </div>

            <div className="p-3.5" style={{ backgroundColor: 'var(--surface-primary)' }}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider">
                  Shared Synthetic Observations (Label-Blind Input)
                </span>
                <ProvenanceTag provenance="simulated-input" compact />
              </div>
              <dl className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11.5px] font-mono-tech tabular-nums">
                <dt className="font-sans" style={{ color: 'var(--text-secondary)' }}>Experiment Timestamp</dt>
                <dd className="text-right">{activeCase.timestampSec.toFixed(1)} s</dd>

                <dt className="font-sans" style={{ color: 'var(--text-secondary)' }}>Relative Brightness</dt>
                <dd className="text-right">
                  {activeCase.frame.relativeBrightnessPct !== null
                    ? `${activeCase.frame.relativeBrightnessPct.toFixed(1)}%`
                    : 'UNAVAILABLE'}
                </dd>

                <dt className="font-sans" style={{ color: 'var(--text-secondary)' }}>Marker Observation</dt>
                <dd className="text-right">
                  {activeCase.frame.markerObservationUrad !== null
                    ? `${activeCase.frame.markerObservationUrad >= 0 ? '+' : ''}${activeCase.frame.markerObservationUrad.toFixed(1)} µrad`
                    : 'UNAVAILABLE'}
                </dd>

                <dt className="font-sans" style={{ color: 'var(--text-secondary)' }}>2D Offset |Δθ|</dt>
                <dd className="text-right">{activeCase.frame.totalAngularErrUrad.toFixed(1)} µrad</dd>

                <dt className="font-sans" style={{ color: 'var(--text-secondary)' }}>Availability / Obstruction</dt>
                <dd className="text-right">
                  {activeCase.frame.observationAvailable ? 'AVAIL' : 'MISSING'} /{' '}
                  {activeCase.frame.obstructionActive ? 'OCCLUDED' : 'CLEAR'}
                </dd>
              </dl>
            </div>
          </div>

          {/* Method A vs Method B Side-by-Side Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 flex-1">
            {/* Method A */}
            <div
              className="p-4 space-y-3"
              style={{
                backgroundColor: 'var(--surface-primary)',
                borderRight: '1px solid var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Method A: Simple Brightness-Only Baseline
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Single-variable brightness threshold (&lt; 55% triggers blind trim)
                  </div>
                </div>
                <DecisionStateBadge state={activeCase.methodA.decisionState} />
              </div>

              <div>
                <div className="text-[10.5px] font-mono-tech uppercase" style={{ color: 'var(--text-muted)' }}>
                  Recommendation &amp; Explanation
                </div>
                <div className="text-[12.5px] font-semibold mt-0.5">{activeCase.methodA.recommendationTitle}</div>
                <p className="text-[11.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {activeCase.methodA.reason}
                </p>
              </div>

              <div>
                <div className="text-[10.5px] font-mono-tech uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                  Missing Evidence / Blind Spots
                </div>
                <ul className="list-disc pl-4 text-[11px] space-y-0.5" style={{ color: 'var(--status-warning)' }}>
                  {activeCase.methodA.missingEvidence.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Method B */}
            <div className="p-4 space-y-3" style={{ backgroundColor: 'var(--surface-primary)' }}>
              <div className="flex items-center justify-between gap-2 pb-2" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <div>
                  <div className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Method B: OptiAlign Evidence-Guided Method
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Multi-signal rule reasoning with qualitative evidence validation
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <EvidenceStateBadge state={activeCase.methodB.evidenceState} />
                  <DecisionStateBadge state={activeCase.methodB.decisionState} />
                </div>
              </div>

              <div>
                <div className="text-[10.5px] font-mono-tech uppercase" style={{ color: 'var(--text-muted)' }}>
                  Recommendation &amp; Explanation
                </div>
                <div className="text-[12.5px] font-semibold mt-0.5">{activeCase.methodB.recommendationTitle}</div>
                <p className="text-[11.5px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {activeCase.methodB.reason}
                </p>
              </div>

              <div>
                <div className="text-[10.5px] font-mono-tech uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                  Missing Evidence
                </div>
                <ul className="list-disc pl-4 text-[11px] space-y-0.5" style={{ color: 'var(--text-muted)' }}>
                  {activeCase.methodB.missingInformation.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>

              <div
                className="p-2.5 text-[11.5px]"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: `1px solid ${activeCase.methodsDisagree ? 'var(--accent-cyan-border)' : 'var(--border-subtle)'}`,
                  borderRadius: '4px',
                }}
              >
                <span className="font-mono-tech text-[10px] uppercase block mb-0.5" style={{ color: 'var(--accent-cyan)' }}>
                  Method Difference Summary
                </span>
                <span style={{ color: 'var(--text-primary)' }}>{activeCase.disagreementReason}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PERFORMANCE METRICS & CHARTS */}
      {activeTab === 'metrics' && (
        <div className="p-4 space-y-4">
          {/* Dual Reporting View Switcher */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Reporting View
              </span>
              <Button
                size="xs"
                variant={reportingScope === 'all' ? 'primary' : 'default'}
                onClick={() => setReportingScope('all')}
              >
                All Executed Observations ({result.deduplication.totalExecutedCases})
              </Button>
              <Button
                size="xs"
                variant={reportingScope === 'unique' ? 'primary' : 'default'}
                onClick={() => setReportingScope('unique')}
              >
                Unique Observations Only ({result.deduplication.uniqueObservationFrames})
              </Button>
            </div>
            <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              RUN ID: {result.runId} · CANONICAL DEDUP: {result.deduplication.repeatedObservations} REPEATED · SEEDS: {result.seedCount}
            </span>
          </div>

          {/* Metric Provenance & Sample Scope Strip */}
          <div
            className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-px overflow-hidden text-[11px]"
            style={{
              backgroundColor: 'var(--border-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            {[
              { label: 'Total Executed Cases', value: `${result.deduplication.totalExecutedCases}` },
              { label: 'Unique Obs. Frames', value: `${result.deduplication.uniqueObservationFrames}` },
              { label: 'Repeated Obs.', value: `${result.deduplication.repeatedObservations}` },
              {
                label: 'Valid / Excluded',
                value: `${activeView.validCount} valid · ${activeView.excludedCount} excl.`,
              },
              {
                label: `Benchmark Seeds (${result.seedCount})`,
                value:
                  mode === 'single' || mode === 'multi'
                    ? 'Fixed Runs (1)'
                    : result.seedsExecuted.join(', '),
              },
              { label: 'Rule Version', value: result.ruleVersion },
              { label: 'Physical Validation', value: 'NOT VALIDATED (Synthetic)' },
            ].map((item) => (
              <div
                key={item.label}
                className="p-2.5"
                style={{ backgroundColor: 'var(--surface-primary)' }}
              >
                <div className="font-mono-tech text-[9.5px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  {item.label}
                </div>
                <div className="font-mono-tech mt-0.5 font-medium break-words" style={{ color: 'var(--text-primary)' }}>
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {(activeView.methodB.falseCorrectionRate.numerator === 0 ||
            activeView.methodB.missedShiftRate.numerator === 0) && (
            <div
              className="px-3 py-2 text-[11.5px]"
              style={{
                backgroundColor: 'var(--status-warning-dim)',
                border: '1px solid var(--status-warning-border)',
                borderRadius: '4px',
                color: 'var(--status-warning)',
              }}
            >
              Small-Sample &amp; Oracle Self-Consistency Notice: Zero observed errors (`0/{activeView.methodB.falseCorrectionRate.denominator}` false corrections, `0/{activeView.methodB.missedShiftRate.denominator}` missed shifts) within `{activeView.label}` ({activeView.sampleSize} cases) reflects synthetic rule consistency only — not empirical accuracy or physical field validation.
            </div>
          )}

          {/* Structured Metrics Table (Numerator / Denominator / Evaluation Unit) */}
          <div
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <SectionHeader
              title={`Executed Synthetic Benchmark Metrics — ${activeView.label}`}
              rightSlot={<span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>{result.seedCount} SEED(S) · {result.ruleVersion}</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    <th className="px-4 py-2 font-medium">Metric</th>
                    <th className="px-4 py-2 font-medium text-right">Method A (Num / Den)</th>
                    <th className="px-4 py-2 font-medium text-right">Method B (Num / Den)</th>
                    <th className="px-4 py-2 font-medium">Evaluation Unit &amp; Integrity Distinction</th>
                  </tr>
                </thead>
                <tbody className="font-mono-tech tabular-nums text-[11.5px]">
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Cases / Valid / Excluded ({activeView.viewKey === 'unique' ? 'Unique' : 'All'})</td>
                    <td className="px-4 py-2 text-right">{activeView.sampleSize} ({activeView.validCount} valid)</td>
                    <td className="px-4 py-2 text-right">{activeView.sampleSize} ({activeView.validCount} valid)</td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {activeView.sampleSize} total · {activeView.availableStreamsCount} available · {activeView.validCount} valid · {activeView.excludedCount} excluded ({activeView.unavailableCount} unavail, {activeView.obstructedCount} obstr).
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">False Correction Rate (Valid Only)</td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--status-warning)' }}>
                      {activeView.methodA.falseCorrectionRate.display}
                    </td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--accent-cyan)' }}>
                      {activeView.methodB.falseCorrectionRate.display}
                    </td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Denominator excludes unavailable &amp; obstructed cases (CORRECTION SUGGESTED on valid non-shifted observations).
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Missed Simulated Shift Rate (Valid Only)</td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--status-error)' }}>
                      {activeView.methodA.missedShiftRate.display}
                    </td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--accent-cyan)' }}>
                      {activeView.methodB.missedShiftRate.display}
                    </td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Denominator excludes unavailable &amp; obstructed cases (valid offset &gt;= 35 µrad missed).
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Expected-Label Agreement (Synthetic Oracle)</td>
                    <td className="px-4 py-2 text-right">{activeView.methodA.exactMatchRate.display}</td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--accent-cyan)' }}>{activeView.methodB.exactMatchRate.display}</td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Rule consistency vs. `deriveExpectedGroundTruth` (valid-only match: A {activeView.methodA.validExactMatchRate.display} · B {activeView.methodB.validExactMatchRate.display}). Not physical accuracy.
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Uncertainty Responses vs. Incorrect Actions</td>
                    <td className="px-4 py-2 text-right">
                      <span style={{ color: 'var(--status-nominal)' }}>{activeView.methodA.correctUncertaintyCount} unc</span>
                      {' · '}
                      <span style={{ color: 'var(--status-error)' }}>{activeView.methodA.incorrectRecommendationsCount} err</span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <span style={{ color: 'var(--status-nominal)' }}>{activeView.methodB.correctUncertaintyCount} unc</span>
                      {' · '}
                      <span style={{ color: 'var(--status-error)' }}>{activeView.methodB.incorrectRecommendationsCount} err</span>
                    </td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Conservative uncertainty deferral (INSPECT / VERIFY / NO DATA) separated from wrong action errors.
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Method Disagreements (A vs. B)</td>
                    <td className="px-4 py-2 text-right">{activeView.methodDisagreementCount} / {activeView.sampleSize}</td>
                    <td className="px-4 py-2 text-right">{activeView.methodDisagreementCount} / {activeView.sampleSize}</td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Cases where Method A and Method B returned different decision states on identical inputs.
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Insufficient Evidence / Conflicting Counts</td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--text-muted)' }}>N/A (No model)</td>
                    <td className="px-4 py-2 text-right">
                      {activeView.insufficientEvidenceCount} insuff. · {activeView.conflictingObservationCount} conflict
                    </td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Qualitative evidence states flagged by Method B.
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Unresolved Cases (INSPECT / VERIFY / NO DATA)</td>
                    <td className="px-4 py-2 text-right">{activeView.methodA.unresolvedCases.display}</td>
                    <td className="px-4 py-2 text-right">{activeView.methodB.unresolvedCases.display}</td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Cases intentionally held for verification or missing data.
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-4 py-2 font-sans">Observation Availability Rate (Available Streams)</td>
                    <td className="px-4 py-2 text-right">{activeView.observationAvailabilityRate.display}</td>
                    <td className="px-4 py-2 text-right">{activeView.observationAvailabilityRate.display}</td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Available receiver streams divided by total observations.
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2 font-sans">Physical Optical Link Validation</td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--status-warning)' }}>NOT VALIDATED</td>
                    <td className="px-4 py-2 text-right" style={{ color: 'var(--status-warning)' }}>NOT VALIDATED</td>
                    <td className="px-4 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Synthetic rule benchmark only; no QPD/FSM bench trials or link recovery times measured.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Side-by-Side Comparison: All Executed vs Unique Observations Only */}
          <div
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <SectionHeader
              title="Deduplication Comparison: All Executed vs. Unique Observations Only"
              rightSlot={<span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>REPEATED FRAMES: {result.deduplication.repeatedObservations}</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead>
                  <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    <th className="px-3 py-2 font-medium">Reporting View</th>
                    <th className="px-3 py-2 font-medium text-right">Cases</th>
                    <th className="px-3 py-2 font-medium text-right">Valid</th>
                    <th className="px-3 py-2 font-medium text-right">Excluded</th>
                    <th className="px-3 py-2 font-medium text-right">A False Corr (Valid)</th>
                    <th className="px-3 py-2 font-medium text-right">B False Corr (Valid)</th>
                    <th className="px-3 py-2 font-medium text-right">A Missed Shift (Valid)</th>
                    <th className="px-3 py-2 font-medium text-right">B Missed Shift (Valid)</th>
                  </tr>
                </thead>
                <tbody className="font-mono-tech tabular-nums">
                  {[result.allExecutedView, result.uniqueOnlyView].map((v) => (
                    <tr key={v.viewKey} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                      <td className="px-3 py-2 font-sans font-medium" style={{ color: reportingScope === v.viewKey ? 'var(--accent-cyan)' : 'var(--text-primary)' }}>
                        {v.label}
                      </td>
                      <td className="px-3 py-2 text-right">{v.sampleSize}</td>
                      <td className="px-3 py-2 text-right">{v.validCount}</td>
                      <td className="px-3 py-2 text-right">{v.excludedCount}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--status-warning)' }}>{v.methodA.falseCorrectionRate.display}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--accent-cyan)' }}>{v.methodB.falseCorrectionRate.display}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--status-error)' }}>{v.methodA.missedShiftRate.display}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--accent-cyan)' }}>{v.methodB.missedShiftRate.display}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Separate Stratum Reporting */}
          <div
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <SectionHeader
              title={`Observation Stratum Reporting — ${activeView.label}`}
              rightSlot={<span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>RULE-ONLY ORACLE</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead>
                  <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    <th className="px-3 py-2 font-medium">Stratum</th>
                    <th className="px-3 py-2 font-medium text-right">Cases</th>
                    <th className="px-3 py-2 font-medium text-right">A Exact</th>
                    <th className="px-3 py-2 font-medium text-right">B Exact</th>
                    <th className="px-3 py-2 font-medium text-right">Incorrect (A / B)</th>
                    <th className="px-3 py-2 font-medium text-right">Correct Uncert. (A / B)</th>
                    <th className="px-3 py-2 font-medium text-right">Disagree</th>
                    <th className="px-3 py-2 font-medium text-right">Unresolved</th>
                    <th className="px-3 py-2 font-medium">Denominator Eligibility</th>
                  </tr>
                </thead>
                <tbody className="font-mono-tech tabular-nums">
                  {activeView.stratumBreakdown.map((row) => (
                    <tr key={row.stratum} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                      <td className="px-3 py-2 font-sans font-medium" style={{ color: 'var(--text-primary)' }}>{row.label}</td>
                      <td className="px-3 py-2 text-right">{row.caseCount}</td>
                      <td className="px-3 py-2 text-right">{row.methodACorrect}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--accent-cyan)' }}>{row.methodBCorrect}</td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--status-error)' }}>
                        {row.methodAIncorrect} / {row.methodBIncorrect}
                      </td>
                      <td className="px-3 py-2 text-right" style={{ color: 'var(--status-nominal)' }}>
                        {row.methodACorrectUncertainty} / {row.methodBCorrectUncertainty}
                      </td>
                      <td className="px-3 py-2 text-right">{row.methodDisagreements}</td>
                      <td className="px-3 py-2 text-right">{row.methodBUnresolved}</td>
                      <td className="px-3 py-2 font-sans text-[11px]" style={{ color: 'var(--text-secondary)' }}>{row.eligibilityNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Canonical Duplicate Observations Table (shown whenever duplicates exist) */}
          {result.deduplication.repeatedObservations > 0 && (
            <div
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <SectionHeader
                title={`Canonical Repeated Observations (${result.deduplication.repeatedObservations} across ${result.seedCount} seeds)`}
                rightSlot={<span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>MATCHED BY CANONICAL TELEMETRY FRAME</span>}
              />
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11.5px]">
                  <thead>
                    <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      <th className="px-3 py-2 font-medium">Repeated Case</th>
                      <th className="px-3 py-2 font-medium">Repeated Seed</th>
                      <th className="px-3 py-2 font-medium">Matches First Case</th>
                      <th className="px-3 py-2 font-medium">First Seed</th>
                      <th className="px-3 py-2 font-medium">Scenario</th>
                      <th className="px-3 py-2 font-medium">Stratum</th>
                      <th className="px-3 py-2 font-medium">Canonical Frame Hash</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-tech tabular-nums">
                    {result.deduplication.repeatedPairs.slice(0, 25).map((dup) => (
                      <tr key={dup.duplicateCaseId} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                        <td className="px-3 py-1.5" style={{ color: 'var(--status-warning)' }}>{dup.duplicateCaseId}</td>
                        <td className="px-3 py-1.5">{dup.duplicateSeed}</td>
                        <td className="px-3 py-1.5" style={{ color: 'var(--accent-cyan)' }}>{dup.firstCaseId}</td>
                        <td className="px-3 py-1.5">{dup.firstSeed}</td>
                        <td className="px-3 py-1.5 font-sans">{dup.scenarioLabel}</td>
                        <td className="px-3 py-1.5">{dup.stratum}</td>
                        <td className="px-3 py-1.5" style={{ color: 'var(--text-muted)' }}>{dup.canonicalFrameHash}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Honest Label-Independence Audit & Limitations */}
          <div
            className="p-3.5 space-y-1.5 text-[11.5px]"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <div className="font-mono-tech text-[10.5px] uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
              Expected-Label Independence Audit &amp; Evaluation Limitations
            </div>
            <p style={{ color: 'var(--text-primary)' }}>{result.labelIndependenceAudit.auditSummary}</p>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {result.evaluationLimitations.map((lim) => (
                <li key={lim}>{lim}</li>
              ))}
            </ul>
          </div>

          {/* Seed-Wise Results Table */}
          <div
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <SectionHeader
              title={`Seed-Wise Benchmark Results (${result.seedBreakdown.length} seed(s))`}
              rightSlot={<span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>{result.runId}</span>}
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead>
                  <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                    <th className="px-3 py-2 font-medium">Seed</th>
                    <th className="px-3 py-2 font-medium text-right">Cases</th>
                    <th className="px-3 py-2 font-medium text-right">Unique</th>
                    <th className="px-3 py-2 font-medium text-right">Repeat</th>
                    <th className="px-3 py-2 font-medium text-right">Valid</th>
                    <th className="px-3 py-2 font-medium text-right">Unavail / Obstr</th>
                    <th className="px-3 py-2 font-medium text-right">Avail Rate</th>
                    <th className="px-3 py-2 font-medium text-right">A Agree</th>
                    <th className="px-3 py-2 font-medium text-right">B Agree</th>
                    <th className="px-3 py-2 font-medium text-right">Disagree</th>
                    <th className="px-3 py-2 font-medium text-right">Unresolved</th>
                  </tr>
                </thead>
                <tbody className="font-mono-tech tabular-nums">
                  {result.seedBreakdown.map((sr) => (
                    <tr key={sr.seed} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                      <td className="px-3 py-1.5 font-semibold" style={{ color: 'var(--accent-cyan)' }}>{sr.seed}</td>
                      <td className="px-3 py-1.5 text-right">{sr.totalCases}</td>
                      <td className="px-3 py-1.5 text-right">{sr.uniqueFrames}</td>
                      <td className="px-3 py-1.5 text-right">{sr.repeatedObservations}</td>
                      <td className="px-3 py-1.5 text-right">{sr.validObservations}</td>
                      <td className="px-3 py-1.5 text-right">{sr.unavailableObservations} / {sr.obstructedObservations}</td>
                      <td className="px-3 py-1.5 text-right">{sr.observationAvailabilityRate.display}</td>
                      <td className="px-3 py-1.5 text-right" style={{ color: 'var(--status-warning)' }}>{sr.methodAAgreement.display}</td>
                      <td className="px-3 py-1.5 text-right" style={{ color: 'var(--accent-cyan)' }}>{sr.methodBAgreement.display}</td>
                      <td className="px-3 py-1.5 text-right">{sr.methodDisagreements}</td>
                      <td className="px-3 py-1.5 text-right">{sr.unresolvedResponses}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Two Charts: Side-by-Side Comparison & Scenario-wise Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div
              className="p-3 flex flex-col h-72"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider mb-2">
                Method A vs. Method B Rate Comparison (%)
              </div>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="metric"
                      tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Sans' }}
                      stroke="#303941"
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      unit="%"
                      width={42}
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
                    <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'IBM Plex Mono' }} />
                    <Bar dataKey="methodA" name="Method A (Baseline)" fill="#E3AF64" isAnimationActive={false} />
                    <Bar dataKey="methodB" name="Method B (OptiAlign)" fill="#61C8D5" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div
              className="p-3 flex flex-col h-72"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider mb-2">
                Scenario-Wise Correct Matches (Count)
              </div>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.scenarioBreakdown} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Sans' }}
                      stroke="#303941"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                      stroke="#303941"
                      width={34}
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
                    <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'IBM Plex Mono' }} />
                    <Bar dataKey="methodACorrect" name="Method A Matches" fill="#E3AF64" isAnimationActive={false} />
                    <Bar dataKey="methodBCorrect" name="Method B Matches" fill="#72C6A1" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SIGNATURE FEATURE — FAILURE EXPLORER */}
      {activeTab === 'failures' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[360px_1fr] min-h-0">
          <div
            className="overflow-y-auto"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderRight: '1px solid var(--border-subtle)',
            }}
          >
            <SectionHeader
              title={`Disagreements & Uncertainty (${result.failureCases.length})`}
              rightSlot={
                <span className="font-mono-tech text-[10px] inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <AlertTriangle size={12} style={{ color: 'var(--status-warning)' }} />
                  <span>
                    Err A:{result.methodA.incorrectRecommendationsCount}/B:{result.methodB.incorrectRecommendationsCount} · Dis:{result.methodDisagreementCount} · Unc:{result.unresolvedTotalCount}
                  </span>
                </span>
              }
            />
            {result.failureCases.length === 0 ? (
              <div className="p-4 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                No incorrect recommendations, method disagreements, or uncertainty responses occurred in this batch.
              </div>
            ) : (
              <div className="divide-y divide-[#242B32]">
                {result.failureCases.map((fc) => {
                  const selected = fc.caseId === activeCase.caseId;
                  return (
                    <button
                      key={fc.caseId}
                      type="button"
                      onClick={() => setSelectedCaseId(fc.caseId)}
                      className="w-full text-left p-3 cursor-pointer transition-colors"
                      style={{
                        backgroundColor: selected ? 'var(--surface-active)' : 'transparent',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-[11px]" style={{ color: 'var(--accent-cyan)' }}>
                          {fc.caseId} · {fc.timestampSec.toFixed(1)}s
                        </span>
                        <span className="font-mono-tech text-[10px]" style={{ color: 'var(--status-warning)' }}>
                          EXP: {fc.expectedInterpretation}
                        </span>
                      </div>
                      <div className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--text-primary)' }}>
                        A: {fc.methodA.decisionState} · B: {fc.methodB.decisionState}
                      </div>
                      <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {fc.disagreementReason}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {activeCase && (
            <div className="p-4 overflow-y-auto space-y-4" style={{ backgroundColor: 'var(--bg-app)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Disagreements &amp; Uncertainty — {activeCase.caseId} ({activeCase.scenarioLabel})
                  </h2>
                  <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                    Separates incorrect recommendations, correct uncertainty responses, and method disagreements without hiding unsuccessful outcomes.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="font-mono-tech text-[10.5px] px-2 py-1"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                      color:
                        !activeCase.methodACorrect || !activeCase.methodBCorrect
                          ? 'var(--status-error)'
                          : 'var(--status-warn)',
                    }}
                  >
                    {!activeCase.methodACorrect || !activeCase.methodBCorrect
                      ? 'INCORRECT RECOMMENDATION'
                      : activeCase.methodB.decisionState === 'INSPECT' ||
                          activeCase.methodB.decisionState === 'VERIFY' ||
                          activeCase.methodB.decisionState === 'NO DATA'
                        ? 'CORRECT UNCERTAINTY'
                        : activeCase.methodsDisagree
                          ? 'METHOD DISAGREEMENT'
                          : 'STRATUM AUDIT'}
                  </span>
                  <Button size="sm" variant="primary" onClick={() => handleReplayCase(activeCase)}>
                    <Play size={12} />
                    <span>Replay Synthetic Case</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12px]">
                <div className="p-3" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                  <div className="text-[10.5px] font-mono-tech uppercase" style={{ color: 'var(--text-muted)' }}>
                    Expected Interpretation
                  </div>
                  <div className="mt-1.5">
                    <DecisionStateBadge state={activeCase.expectedInterpretation} />
                  </div>
                  <div className="text-[11px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                    Scenario: {activeCase.scenarioLabel}
                  </div>
                </div>

                <div className="p-3" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                  <div className="text-[10.5px] font-mono-tech uppercase" style={{ color: 'var(--text-muted)' }}>
                    Method A Actual
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <DecisionStateBadge state={activeCase.methodA.decisionState} />
                    <span className="font-mono-tech text-[10px]" style={{ color: activeCase.methodACorrect ? 'var(--status-nominal)' : 'var(--status-error)' }}>
                      {activeCase.methodACorrect ? 'MATCH' : 'MISMATCH'}
                    </span>
                  </div>
                  <div className="text-[11px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {activeCase.methodA.reason}
                  </div>
                </div>

                <div className="p-3" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                  <div className="text-[10.5px] font-mono-tech uppercase" style={{ color: 'var(--text-muted)' }}>
                    Method B Actual &amp; Evidence
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                    <DecisionStateBadge state={activeCase.methodB.decisionState} />
                    <EvidenceStateBadge state={activeCase.methodB.evidenceState} />
                  </div>
                  <div className="text-[11px] mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                    {activeCase.methodB.reason}
                  </div>
                </div>
              </div>

              <div className="p-3 space-y-2" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                <div className="text-[11px] font-semibold uppercase tracking-wider">Reason for Disagreement / Uncertainty</div>
                <p className="text-[12px]" style={{ color: 'var(--text-primary)' }}>{activeCase.disagreementReason}</p>
                <div className="text-[11px] pt-2" style={{ borderTop: '1px solid var(--border-muted)', color: 'var(--text-secondary)' }}>
                  <strong>Original Synthetic Observations:</strong> Brightness{' '}
                  {activeCase.frame.relativeBrightnessPct !== null ? `${activeCase.frame.relativeBrightnessPct.toFixed(1)}%` : 'UNAVAILABLE'}, Marker{' '}
                  {activeCase.frame.markerObservationUrad !== null ? `${activeCase.frame.markerObservationUrad.toFixed(1)} µrad` : 'UNAVAILABLE'}, 2D Offset{' '}
                  {activeCase.frame.totalAngularErrUrad.toFixed(1)} µrad, Est. Rx {activeCase.frame.rxPowerDbm.toFixed(2)} dBm.
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FILTERABLE EXPERIMENT TABLE */}
      {activeTab === 'table' && (
        <div className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by case ID, scenario, or state..."
                aria-label="Filter benchmark cases"
                className="w-full h-7 pl-8 pr-2.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--surface-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              />
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: `All (${result.cases.length})` },
                  { id: 'unique', label: `Unique (${result.deduplication.uniqueObservationFrames})` },
                  { id: 'duplicates', label: `Repeated (${result.deduplication.repeatedObservations})` },
                  { id: 'disagree', label: 'Disagreements' },
                  { id: 'failures', label: 'Disagreements & Uncertainty' },
                ] as const
              ).map((f) => (
                <Button
                  key={f.id}
                  size="xs"
                  variant={tableFilter === f.id ? 'primary' : 'default'}
                  onClick={() => setTableFilter(f.id)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </div>

          <div
            className="overflow-x-auto"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <table className="w-full text-left border-collapse text-[11.5px]">
              <thead>
                <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                  <th className="px-3 py-2 font-medium">Case ID</th>
                  <th className="px-3 py-2 font-medium">Seed</th>
                  <th className="px-3 py-2 font-medium">Scenario</th>
                  <th className="px-3 py-2 font-medium">Frame Status</th>
                  <th className="px-3 py-2 font-medium text-right">Time</th>
                  <th className="px-3 py-2 font-medium">Expected</th>
                  <th className="px-3 py-2 font-medium">Method A</th>
                  <th className="px-3 py-2 font-medium">Method B</th>
                  <th className="px-3 py-2 font-medium">Evidence</th>
                  <th className="px-3 py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTableCases.map((c) => (
                  <tr key={c.caseId} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                    <td className="px-3 py-2 font-mono-tech" style={{ color: 'var(--accent-cyan)' }}>{c.caseId}</td>
                    <td className="px-3 py-2 font-mono-tech">{c.seed}</td>
                    <td className="px-3 py-2">{c.scenarioLabel}</td>
                    <td className="px-3 py-2 font-mono-tech text-[10.5px]">
                      {c.isDuplicateObservation ? (
                        <span style={{ color: 'var(--status-warning)' }}>REPEAT ({c.duplicateOfCaseId})</span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>UNIQUE ({c.canonicalFrameHash})</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono-tech text-right tabular-nums">{c.timestampSec.toFixed(1)}s</td>
                    <td className="px-3 py-2"><DecisionStateBadge state={c.expectedInterpretation} /></td>
                    <td className="px-3 py-2"><DecisionStateBadge state={c.methodA.decisionState} /></td>
                    <td className="px-3 py-2"><DecisionStateBadge state={c.methodB.decisionState} /></td>
                    <td className="px-3 py-2"><EvidenceStateBadge state={c.methodB.evidenceState} /></td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="default"
                          onClick={() => {
                            setSelectedCaseId(c.caseId);
                            setActiveTab('compare');
                          }}
                        >
                          <Eye size={11} />
                          <span>Compare</span>
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            setSelectedCaseId(c.caseId);
                            setActiveTab('failures');
                          }}
                          title="Inspect in Disagreements & Uncertainty"
                        >
                          <BarChart3 size={11} />
                        </Button>
                        <Button size="xs" variant="primary" onClick={() => handleReplayCase(c)}>
                          <Play size={11} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
