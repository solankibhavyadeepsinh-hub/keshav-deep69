import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  deleteReportApi,
  downloadPreviewPdfApi,
  downloadSavedReportPdfBlobApi,
  EvidencePackageBundle,
  fetchAnalyticsFromApi,
  fetchPreviewEvidencePackageApi,
  fetchSavedEvidencePackageApi,
  generateReportApi,
  listReportsFromApi,
  renameReportApi,
  ReportGenerateRequest,
  ReportSnapshot,
  ReportType,
  ResearchAnalytics,
} from '../api/optialignApi';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DecisionStateBadge, EvidenceStateBadge } from '../components/ui/DecisionBadges';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { SectionHeader } from '../components/ui/SectionHeader';
import { useWorkspace } from '../state/WorkspaceContext';
import { DecisionState, EvidenceState } from '../types/optialign';
import {
  buildReportCsv,
  computeLocalAnalytics,
  generateLocalReportSnapshot,
} from '../utils/reportEngine';

type ReportsTab = 'generate' | 'analytics' | 'archive';

const REPORT_SECTIONS = [
  { id: 'executive-summary', label: 'Executive Summary' },
  { id: 'configuration', label: 'Experiment Configuration' },
  { id: 'observations', label: 'Input Observations' },
  { id: 'decisions', label: 'Decision Explanations' },
  { id: 'comparison', label: 'Comparison Results & Chart' },
  { id: 'failures', label: 'Disagreements & Uncertainty' },
  { id: 'traceability', label: 'Evidence Traceability' },
  { id: 'limitations', label: 'Limitations & Notes' },
];

export const ReportsView: React.FC = () => {
  const {
    experiments,
    activeExperiment,
    benchmarkHistory,
    backendStatus,
    isReviewer,
    selectExperiment,
    setActiveNav,
  } = useWorkspace();

  const [tab, setTab] = useState<ReportsTab>('generate');
  const [reportType, setReportType] = useState<ReportType>('single');
  const [title, setTitle] = useState<string>(`Engineering Evaluation — ${activeExperiment.id}`);
  const [selectedExpIds, setSelectedExpIds] = useState<string[]>([activeExperiment.id]);
  const [selectedBmId, setSelectedBmId] = useState<string>(benchmarkHistory[0]?.id ?? '');
  const [selectedSections, setSelectedSections] = useState<string[]>(
    REPORT_SECTIONS.map((s) => s.id),
  );
  const [reviewerNotes, setReviewerNotes] = useState<string>(
    'Synthetic educational evaluation reviewed inside OptiAlign workspace.',
  );

  const [previewSnapshot, setPreviewSnapshot] = useState<ReportSnapshot | null>(null);
  const [savedReportId, setSavedReportId] = useState<string | null>(null);
  const [archive, setArchive] = useState<ReportSnapshot[]>([]);
  const [analytics, setAnalytics] = useState<ResearchAnalytics | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);

  // Archive filters
  const [archiveQuery, setArchiveQuery] = useState('');
  const [archiveType, setArchiveType] = useState<'all' | ReportType>('all');
  const [archiveFrom, setArchiveFrom] = useState('');
  const [archiveTo, setArchiveTo] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingDelete, setPendingDelete] = useState<ReportSnapshot | null>(null);
  const loadSeqRef = useRef(0);
  const genSeqRef = useRef(0);

  const effectiveExperiments = useMemo(
    () => experiments.map((e) => (e.id === activeExperiment.id ? activeExperiment : e)),
    [activeExperiment, experiments],
  );

  const loadAnalyticsAndArchive = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    if (backendStatus === 'connected') {
      try {
        const [a, list] = await Promise.all([
          fetchAnalyticsFromApi(),
          listReportsFromApi({
            q: archiveQuery || undefined,
            reportType: archiveType,
            dateFrom: archiveFrom || undefined,
            dateTo: archiveTo || undefined,
          }),
        ]);
        if (seq !== loadSeqRef.current) return;
        setAnalytics(a);
        setArchive(list);
        return;
      } catch {
        if (seq !== loadSeqRef.current) return;
        // Fallback below
      }
    }
    if (seq !== loadSeqRef.current) return;
    setAnalytics(computeLocalAnalytics(effectiveExperiments, benchmarkHistory));
  }, [archiveFrom, archiveQuery, archiveTo, archiveType, backendStatus, benchmarkHistory, effectiveExperiments]);

  useEffect(() => {
    void loadAnalyticsAndArchive();
  }, [loadAnalyticsAndArchive]);

  const buildReq = (save: boolean): ReportGenerateRequest => ({
    title: title.trim() || `OptiAlign Report (${reportType})`,
    reportType,
    experimentIds: selectedExpIds,
    benchmarkRunId: selectedBmId || null,
    selectedSections,
    reviewerNotes,
    save,
  });

  const handleGenerate = useCallback(
    async (save: boolean) => {
      const seq = ++genSeqRef.current;
      setBusy(true);
      setErrorMsg(null);
      setStatusMsg(null);
      const req = buildReq(save);
      try {
        if (backendStatus === 'connected') {
          const snap = await generateReportApi(req);
          if (seq !== genSeqRef.current) return;
          setPreviewSnapshot(snap);
          setSavedReportId(save ? snap.id : null);
          if (save) {
            setStatusMsg(`Saved immutable report snapshot ${snap.id} to SQLite.`);
            await loadAnalyticsAndArchive();
          }
        } else {
          const localSnap = generateLocalReportSnapshot(req, effectiveExperiments, benchmarkHistory);
          if (seq !== genSeqRef.current) return;
          setPreviewSnapshot(localSnap);
          if (save) {
            setArchive((prev) => [localSnap, ...prev]);
            setSavedReportId(localSnap.id);
            setStatusMsg(`Saved report snapshot ${localSnap.id} in session memory (backend offline).`);
          }
        }
      } catch (err) {
        if (seq === genSeqRef.current) {
          setErrorMsg((err as Error).message);
        }
      } finally {
        if (seq === genSeqRef.current) {
          setBusy(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [backendStatus, benchmarkHistory, experiments, loadAnalyticsAndArchive, reportType, reviewerNotes, selectedBmId, selectedExpIds, selectedSections, title],
  );

  // Initialize first preview on mount
  useEffect(() => {
    if (!previewSnapshot && experiments.length > 0) {
      const initReq: ReportGenerateRequest = {
        title: `Engineering Evaluation — ${activeExperiment.id}`,
        reportType: 'single',
        experimentIds: [activeExperiment.id],
        benchmarkRunId: benchmarkHistory[0]?.id ?? null,
        selectedSections: REPORT_SECTIONS.map((s) => s.id),
        reviewerNotes,
        save: false,
      };
      setPreviewSnapshot(generateLocalReportSnapshot(initReq, effectiveExperiments, benchmarkHistory));
    }
  }, [activeExperiment.id, benchmarkHistory, effectiveExperiments, experiments.length, previewSnapshot, reviewerNotes]);

  const handleDownloadPdf = async (targetReport?: ReportSnapshot) => {
    setErrorMsg(null);
    const snap = targetReport ?? previewSnapshot;
    if (!snap) return;

    if (backendStatus === 'connected') {
      try {
        const blob =
          targetReport || (savedReportId && savedReportId === snap.id)
            ? await downloadSavedReportPdfBlobApi(snap.id)
            : await downloadPreviewPdfApi(buildReq(false));
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download =
          targetReport || (savedReportId && savedReportId === snap.id)
            ? `${snap.id.toLowerCase()}.pdf`
            : `${snap.id.toLowerCase()}-preview.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      } catch (err) {
        setErrorMsg(`PDF download failed: ${(err as Error).message}`);
        return;
      }
    }
    window.print();
  };

  const handleDownloadCsv = (snap: ReportSnapshot) => {
    const csv = buildReportCsv(snap);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${snap.id.toLowerCase()}-traceability.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = (snap: ReportSnapshot) => {
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${snap.id.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadEvidencePackage = async (targetReport?: ReportSnapshot) => {
    setErrorMsg(null);
    const snap = targetReport ?? previewSnapshot;
    if (!snap) return;

    try {
      let pkg: EvidencePackageBundle;
      if (backendStatus === 'connected') {
        pkg =
          targetReport || (savedReportId && savedReportId === snap.id)
            ? await fetchSavedEvidencePackageApi(snap.id)
            : await fetchPreviewEvidencePackageApi(buildReq(false));
      } else {
        const linkedBm = benchmarkHistory.find((b) => b.id === snap.benchmarkRunId) ?? benchmarkHistory[0] ?? null;
        const sourceExps = experiments.filter((e) => snap.sourceExperimentIds.includes(e.id));
        pkg = {
          packageSchema: 'optialign.evidence-package.v1',
          exportedAtIso: new Date().toISOString(),
          applicationVersion: snap.appVersion,
          dataSource: 'synthetic_only',
          disclaimer:
            'SYNTHETIC SIMULATION — NOT FIELD VALIDATED. Offline export excludes credentials/secrets; embedded PDF bytes require live backend connection.',
          evaluationDefinitions: {
            baselineMethodA: 'CORRECTION SUGGESTED when relativeBrightnessPct < 55%; NO DATA when unavailable.',
            optialignMethodB: 'Label-blind evidence rules (HOLD, CORRECTION SUGGESTED, INSPECT, VERIFY, NO DATA).',
            falseCorrectionRate: 'CORRECTION SUGGESTED numerator / valid unobstructed non-shifted cases (excludes unavailable & obstructed).',
            missedSimulatedShiftRate: 'Non-correction/non-verify numerator / valid unobstructed shifted cases (>= 35 urad; excludes unavailable & obstructed).',
            incorrectRecommendations: 'Method outputs deviating from expected interpretation.',
            correctUncertaintyResponses: 'Proper INSPECT, VERIFY, or NO DATA responses matched to uncertain or excluded observations.',
            excludedObservations: 'Frames with observationAvailable == false or obstructionActive == true.',
            uniqueOnlyReporting: 'Canonical telemetry frame deduplication independent of caseId/seed across all/unique views.',
            oracleIndependenceAudit: 'Method A & B never observe expected labels; deriveExpectedGroundTruth shares Method B thresholds (rule consistency check, not physical truth).',
          },
          benchmarkConfiguration: linkedBm?.config ?? null,
          comparisonResults: linkedBm?.summary ?? (snap.comparisonSummary as Record<string, unknown> | null),
          failureCases: linkedBm?.failureCases ?? snap.failureCases,
          syntheticExperiments: sourceExps,
          reportSnapshot: snap,
          generatedReportPdfFilename: `${snap.id.toLowerCase()}.pdf`,
          generatedReportPdfBase64: null,
        };
      }

      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${snap.id.toLowerCase()}-evidence-package.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(`Evidence package export failed: ${(err as Error).message}`);
    }
  };

  const handleNavigateSourceExperiment = (expId: string) => {
    const exists = experiments.some((e) => e.id === expId);
    if (!exists) {
      setErrorMsg(`Source experiment ${expId} is no longer in the library; historical report snapshot remains preserved.`);
      return;
    }
    selectExperiment(expId, 'inspect');
    setActiveNav('workspace');
  };

  const toggleExpSelection = (id: string) => {
    setSelectedExpIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id],
    );
  };

  const toggleSection = (secId: string) => {
    setSelectedSections((prev) =>
      prev.includes(secId)
        ? prev.length > 1
          ? prev.filter((x) => x !== secId)
          : prev
        : [...prev, secId],
    );
  };

  const filteredArchive = useMemo(() => {
    return archive.filter((r) => {
      if (archiveType !== 'all' && r.reportType !== archiveType) return false;
      const d = r.createdAt.slice(0, 10);
      if (archiveFrom && d < archiveFrom) return false;
      if (archiveTo && d > archiveTo) return false;
      if (!archiveQuery.trim()) return true;
      const q = archiveQuery.toLowerCase();
      return (
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.sourceExperimentIds.some((id) => id.toLowerCase().includes(q))
      );
    });
  }, [archive, archiveFrom, archiveQuery, archiveTo, archiveType]);

  const comparisonBars = useMemo(() => {
    if (!previewSnapshot?.comparisonSummary) return [];
    const ma = previewSnapshot.comparisonSummary.methodA;
    const mb = previewSnapshot.comparisonSummary.methodB;
    return [
      {
        metric: 'False Corr (%)',
        methodA: ma.falseCorrectionRate?.percent ?? 0,
        methodB: mb.falseCorrectionRate?.percent ?? 0,
      },
      {
        metric: 'Missed Shift (%)',
        methodA: ma.missedShiftRate?.percent ?? 0,
        methodB: mb.missedShiftRate?.percent ?? 0,
      },
      {
        metric: 'Exact Match (%)',
        methodA: ma.exactMatchRate?.percent ?? 0,
        methodB: mb.exactMatchRate?.percent ?? 0,
      },
    ];
  }, [previewSnapshot]);

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
      {/* Top Header */}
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
              Reports &amp; Research Analytics
            </h1>
            <ProvenanceTag provenance="simulated-input" compact />
            <span
              className="font-mono-tech text-[10px] px-2 py-0.5 uppercase"
              style={{
                backgroundColor: 'var(--status-warning-dim)',
                color: 'var(--status-warning)',
                border: '1px solid var(--status-warning-border)',
                borderRadius: '4px',
              }}
            >
              SYNTHETIC SIMULATION — NOT FIELD VALIDATED
            </span>
          </div>
          <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Generate A4 engineering PDFs, inspect full evidence traceability, analyze stored experiments, and archive immutable snapshots.
          </p>
        </div>

        <div className="flex items-center gap-1" role="tablist" aria-label="Reports tabs">
          {(
            [
              { id: 'generate', label: 'Generate & Preview' },
              { id: 'analytics', label: 'Research Analytics' },
              { id: 'archive', label: `Saved Reports (${archive.length})` },
            ] as { id: ReportsTab; label: string }[]
          ).map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={tab === t.id ? 'primary' : 'default'}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </Button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div
          className="flex items-center justify-between px-4 py-1.5 text-[11.5px] shrink-0"
          style={{
            backgroundColor: 'var(--status-nominal-dim)',
            borderBottom: '1px solid var(--status-nominal-border)',
            color: 'var(--status-nominal)',
          }}
        >
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          className="flex items-center justify-between px-4 py-1.5 text-[11.5px] shrink-0"
          style={{
            backgroundColor: 'var(--status-error-dim)',
            borderBottom: '1px solid var(--status-error-border)',
            color: 'var(--status-error)',
          }}
        >
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {/* TAB 1: GENERATE & PREVIEW */}
      {tab === 'generate' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[340px_1fr] min-h-0 overflow-y-auto lg:overflow-hidden">
          {/* Configuration Rail */}
          <div
            className="lg:overflow-y-auto shrink-0"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderRight: '1px solid var(--border-subtle)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <SectionHeader title="Report Configuration" />
            <div className="p-3 space-y-3 text-[12px]">
              <div>
                <label htmlFor="rpt-type" className="block mb-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Report Type
                </label>
                <select
                  id="rpt-type"
                  value={reportType}
                  onChange={(e) => {
                    const rt = e.target.value as ReportType;
                    setReportType(rt);
                    setTitle(
                      rt === 'single'
                        ? `Single Experiment Report — ${selectedExpIds[0] ?? activeExperiment.id}`
                        : rt === 'comparative'
                          ? 'Comparative Benchmark Report'
                          : 'Failure & Uncertainty Analysis Report',
                    );
                  }}
                  className="w-full h-7 px-2 text-[12px]"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <option value="single">Single Experiment Report</option>
                  <option value="comparative">Comparative Benchmark Report</option>
                  <option value="failure">Failure Analysis Report</option>
                </select>
              </div>

              <div>
                <label htmlFor="rpt-title" className="block mb-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Report Title
                </label>
                <input
                  id="rpt-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-7 px-2 text-[12px]"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </div>

              <div>
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Stored Experiments ({selectedExpIds.length} selected)
                </div>
                <div
                  className="max-h-36 overflow-y-auto p-1.5 space-y-1"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  {experiments.map((exp) => {
                    const checked = selectedExpIds.includes(exp.id);
                    return (
                      <label key={exp.id} className="flex items-center gap-2 px-1.5 py-1 text-[11px] cursor-pointer hover:bg-[#252D35]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExpSelection(exp.id)}
                          className="accent-[#61C8D5]"
                        />
                        <span className="font-mono-tech text-[10.5px]" style={{ color: 'var(--accent-cyan)' }}>
                          {exp.id}
                        </span>
                        <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                          {exp.name}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {benchmarkHistory.length > 0 && (
                <div>
                  <label htmlFor="rpt-bm" className="block mb-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Linked Benchmark Run
                  </label>
                  <select
                    id="rpt-bm"
                    value={selectedBmId}
                    onChange={(e) => setSelectedBmId(e.target.value)}
                    className="w-full h-7 px-2 font-mono-tech text-[11px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  >
                    <option value="">None</option>
                    {benchmarkHistory.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.id} (Seed {b.seed} · {b.totalExperiments} cases)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Report Sections
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {REPORT_SECTIONS.map((sec) => (
                    <label key={sec.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSections.includes(sec.id)}
                        onChange={() => toggleSection(sec.id)}
                        className="accent-[#61C8D5]"
                      />
                      <span>{sec.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="rpt-notes" className="block mb-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Reviewer Notes
                </label>
                <textarea
                  id="rpt-notes"
                  rows={3}
                  value={reviewerNotes}
                  onChange={(e) => setReviewerNotes(e.target.value)}
                  className="w-full p-2 text-[11.5px] resize-none"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                />
              </div>

              {isReviewer && (
                <div
                  className="px-2.5 py-2 text-[11px]"
                  style={{
                    backgroundColor: 'var(--status-warning-dim)',
                    border: '1px solid var(--status-warning-border)',
                    borderRadius: '4px',
                    color: 'var(--status-warning)',
                  }}
                >
                  Read-only Reviewer mode: open archived reports or export PDF/CSV/JSON. Saving new report snapshots requires Operator permissions.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  size="sm"
                  variant="default"
                  disabled={busy || (isReviewer && backendStatus === 'connected')}
                  onClick={() => void handleGenerate(false)}
                >
                  <RefreshCw size={12} />
                  <span>Regenerate</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy || isReviewer}
                  onClick={() => void handleGenerate(true)}
                >
                  <Save size={12} />
                  <span>Save Snapshot</span>
                </Button>
              </div>
            </div>
          </div>

          {/* Live A4 Report Preview */}
          <div className="overflow-y-auto p-4 md:p-6" style={{ backgroundColor: 'var(--bg-app)' }}>
            {previewSnapshot && (
              <div className="max-w-4xl mx-auto space-y-4">
                {/* Export Bar */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                  }}
                >
                  <div className="font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    PREVIEW: <strong style={{ color: 'var(--accent-cyan)' }}>{previewSnapshot.id}</strong> · {previewSnapshot.appVersion}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button size="xs" variant="primary" onClick={() => void handleDownloadPdf()}>
                      <FileText size={12} />
                      <span>Download PDF (A4)</span>
                    </Button>
                    <Button size="xs" variant="default" onClick={() => handleDownloadCsv(previewSnapshot)}>
                      <Download size={12} />
                      <span>CSV</span>
                    </Button>
                    <Button size="xs" variant="default" onClick={() => handleDownloadJson(previewSnapshot)}>
                      <Download size={12} />
                      <span>JSON</span>
                    </Button>
                    <Button size="xs" variant="default" onClick={() => void handleDownloadEvidencePackage()}>
                      <Download size={12} />
                      <span>Evidence Package</span>
                    </Button>
                  </div>
                </div>

                {/* A4 Engineering Document Surface */}
                <article
                  className="p-6 space-y-5"
                  style={{
                    backgroundColor: 'var(--surface-primary)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: '4px',
                  }}
                >
                  {/* Document Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <div className="flex items-start gap-3">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <rect x="2" y="2" width="20" height="20" rx="3" stroke="#303941" strokeWidth="1.25" fill="#0D1115" />
                        <line x1="4" y1="12" x2="20" y2="12" stroke="#61C8D5" strokeWidth="1.5" />
                        <line x1="12" y1="5" x2="12" y2="19" stroke="#A1ADB7" strokeWidth="1" strokeDasharray="2 2" />
                        <circle cx="12" cy="12" r="3.5" stroke="#E6EBEF" strokeWidth="1.25" />
                      </svg>
                      <div>
                        <div className="font-mono-tech text-[10px] tracking-widest uppercase" style={{ color: 'var(--status-warning)' }}>
                          {previewSnapshot.syntheticLabel}
                        </div>
                        <h2 className="text-[16px] font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                          {previewSnapshot.title}
                        </h2>
                      </div>
                    </div>
                    <div className="font-mono-tech text-[10.5px] text-right space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                      <div>REPORT ID: {previewSnapshot.id}</div>
                      <div>EXPERIMENTS: {previewSnapshot.sourceExperimentIds.join(', ') || 'None'}</div>
                      <div>GENERATED: {previewSnapshot.createdAt.slice(0, 19)}Z</div>
                      <div>EXP RULE(S): {previewSnapshot.experimentRuleSummary || previewSnapshot.ruleVersion}</div>
                      <div>
                        VERSION: {previewSnapshot.appVersion} · BENCHMARK: {previewSnapshot.benchmarkRuleVersion ?? 'None (Separate)'}
                      </div>
                    </div>
                  </div>

                  {previewSnapshot.selectedSections.includes('executive-summary') && (
                    <section>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--accent-cyan)' }}>
                        1. Executive Summary
                      </h3>
                      <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                        {previewSnapshot.executiveSummary}
                      </p>
                    </section>
                  )}

                  {previewSnapshot.selectedSections.includes('configuration') && (
                    <section>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--accent-cyan)' }}>
                        2. Experiment Configuration
                      </h3>
                      <div className="overflow-x-auto" style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                        <table className="w-full text-left border-collapse text-[11.5px]">
                          <thead>
                            <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                              <th className="px-3 py-1.5">Exp ID</th>
                              <th className="px-3 py-1.5">Rule Version</th>
                              <th className="px-3 py-1.5">Scenario</th>
                              <th className="px-3 py-1.5 text-right">Duration</th>
                              <th className="px-3 py-1.5 text-right">Brightness</th>
                              <th className="px-3 py-1.5 text-right">Peak |Δθ|</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono-tech tabular-nums">
                            {previewSnapshot.experimentSnapshots.map((e) => (
                              <tr key={e.id} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                                <td className="px-3 py-1.5" style={{ color: 'var(--accent-cyan)' }}>{e.id}</td>
                                <td className="px-3 py-1.5 text-[10.5px]">
                                  {e.algorithmVersion ?? previewSnapshot.experimentRuleVersions?.[e.id] ?? previewSnapshot.ruleVersion}
                                </td>
                                <td className="px-3 py-1.5 font-sans">{e.scenario}</td>
                                <td className="px-3 py-1.5 text-right">{e.durationSec}s</td>
                                <td className="px-3 py-1.5 text-right">{e.relativeBrightnessPct}%</td>
                                <td className="px-3 py-1.5 text-right">{e.peakAngularErrorUrad.toFixed(1)} µrad</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {previewSnapshot.selectedSections.includes('decisions') && (
                    <section>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--accent-cyan)' }}>
                        3. Decision Explanations (Sampled Transitions)
                      </h3>
                      <div className="overflow-x-auto" style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                        <table className="w-full text-left border-collapse text-[11.5px]">
                          <thead>
                            <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                              <th className="px-3 py-1.5">Exp ID</th>
                              <th className="px-3 py-1.5">Time</th>
                              <th className="px-3 py-1.5">Rule</th>
                              <th className="px-3 py-1.5">Decision</th>
                              <th className="px-3 py-1.5">Evidence</th>
                              <th className="px-3 py-1.5">Explanation</th>
                            </tr>
                          </thead>
                          <tbody>
                            {previewSnapshot.decisionSummary.slice(0, 10).map((d, idx) => (
                              <tr key={`${d.experimentId}-${d.tSec}-${idx}`} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                                <td className="px-3 py-1.5 font-mono-tech">{d.experimentId}</td>
                                <td className="px-3 py-1.5 font-mono-tech tabular-nums">{d.tSec.toFixed(1)}s</td>
                                <td className="px-3 py-1.5 font-mono-tech text-[10px]">
                                  {d.ruleVersion ?? previewSnapshot.experimentRuleVersions?.[d.experimentId] ?? previewSnapshot.ruleVersion}
                                </td>
                                <td className="px-3 py-1.5">
                                  <DecisionStateBadge state={d.decisionState as DecisionState} />
                                </td>
                                <td className="px-3 py-1.5">
                                  <EvidenceStateBadge state={d.evidenceState as EvidenceState} />
                                </td>
                                <td className="px-3 py-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>{d.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {previewSnapshot.selectedSections.includes('comparison') && comparisonBars.length > 0 && (
                    <section className="space-y-2.5">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--accent-cyan)' }}>
                        4. Comparative Benchmark Chart
                      </h3>
                      {previewSnapshot.comparisonSummary?.deduplication && (
                        <div
                          className="px-3 py-2 font-mono-tech text-[10.5px] flex flex-wrap gap-x-4 gap-y-1"
                          style={{
                            backgroundColor: 'var(--surface-secondary)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '4px',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <span>SEEDS ({previewSnapshot.comparisonSummary.seedCount ?? 1}): {(previewSnapshot.comparisonSummary.seedsExecuted ?? [previewSnapshot.comparisonSummary.seed]).join(', ')}</span>
                          <span>EXECUTED: {previewSnapshot.comparisonSummary.deduplication.totalExecutedCases}</span>
                          <span>UNIQUE: {previewSnapshot.comparisonSummary.deduplication.uniqueObservationFrames}</span>
                          <span>REPEATED: {previewSnapshot.comparisonSummary.deduplication.repeatedObservations}</span>
                          {previewSnapshot.comparisonSummary.uniqueOnlyView && (
                            <span>
                              UNIQUE FALSE CORR B: {previewSnapshot.comparisonSummary.uniqueOnlyView.methodB.falseCorrectionRate?.display ?? 'N/A'}
                            </span>
                          )}
                          <span>VALIDATION: NOT PHYSICALLY VALIDATED</span>
                        </div>
                      )}
                      <div className="h-52 p-2" style={{ backgroundColor: 'var(--surface-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={comparisonBars}>
                            <CartesianGrid stroke="#242B32" strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="metric" tick={{ fill: '#A1ADB7', fontSize: 10 }} stroke="#303941" />
                            <YAxis domain={[0, 100]} unit="%" tick={{ fill: '#A1ADB7', fontSize: 10 }} stroke="#303941" width={40} />
                            <Legend wrapperStyle={{ fontSize: '10.5px', fontFamily: 'IBM Plex Mono' }} />
                            <Bar dataKey="methodA" name="Method A (Baseline)" fill="#E3AF64" isAnimationActive={false} />
                            <Bar dataKey="methodB" name="Method B (OptiAlign)" fill="#61C8D5" isAnimationActive={false} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </section>
                  )}

                  {previewSnapshot.selectedSections.includes('failures') && previewSnapshot.failureCases.length > 0 && (
                    <section>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--accent-cyan)' }}>
                        5. Disagreements &amp; Uncertainty ({previewSnapshot.failureCases.length})
                      </h3>
                      <div className="overflow-x-auto" style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                              <th className="px-2.5 py-1.5">Case</th>
                              <th className="px-2.5 py-1.5">Expected</th>
                              <th className="px-2.5 py-1.5">Method A</th>
                              <th className="px-2.5 py-1.5">Method B</th>
                              <th className="px-2.5 py-1.5">Reason</th>
                            </tr>
                          </thead>
                          <tbody>
                            {previewSnapshot.failureCases.slice(0, 8).map((fc) => (
                              <tr key={fc.caseId} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                                <td className="px-2.5 py-1.5 font-mono-tech">{fc.caseId}</td>
                                <td className="px-2.5 py-1.5 font-mono-tech">{fc.expectedInterpretation}</td>
                                <td className="px-2.5 py-1.5 font-mono-tech">{fc.methodADecision}</td>
                                <td className="px-2.5 py-1.5 font-mono-tech">{fc.methodBDecision}</td>
                                <td className="px-2.5 py-1.5" style={{ color: 'var(--text-secondary)' }}>{fc.disagreementReason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {previewSnapshot.selectedSections.includes('traceability') && (
                    <section>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: 'var(--accent-cyan)' }}>
                        6. Evidence Traceability (Click Source Experiment to Inspect)
                      </h3>
                      <div className="overflow-x-auto" style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                              <th className="px-2.5 py-1.5">Result</th>
                              <th className="px-2.5 py-1.5">Value</th>
                              <th className="px-2.5 py-1.5">Source Exp ID</th>
                              <th className="px-2.5 py-1.5">Rule / Seed</th>
                              <th className="px-2.5 py-1.5">Method (Num / Den)</th>
                              <th className="px-2.5 py-1.5 text-right">Navigate</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono-tech tabular-nums">
                            {previewSnapshot.traceability.map((tr) => (
                              <tr key={tr.metricLabel} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                                <td className="px-2.5 py-1.5 font-sans">{tr.metricLabel}</td>
                                <td className="px-2.5 py-1.5">{tr.valueDisplay}</td>
                                <td className="px-2.5 py-1.5" style={{ color: 'var(--accent-cyan)' }}>{tr.sourceExperimentId}</td>
                                <td className="px-2.5 py-1.5 text-[10px]">
                                  {tr.ruleVersion} · {tr.benchmarkSeed ?? 'N/A'}
                                </td>
                                <td className="px-2.5 py-1.5 font-sans text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                                  {tr.calculationMethod} ({tr.numerator ?? '-'}/{tr.denominator ?? '-'})
                                </td>
                                <td className="px-2.5 py-1.5 text-right">
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={() => handleNavigateSourceExperiment(tr.sourceExperimentId)}
                                  >
                                    <ExternalLink size={11} />
                                    <span>Open</span>
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )}

                  {previewSnapshot.selectedSections.includes('limitations') && (
                    <section className="pt-3" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--accent-cyan)' }}>
                        7. Limitations &amp; Reviewer Notes
                      </h3>
                      <ul className="list-disc pl-4 text-[11.5px] space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {previewSnapshot.limitations.map((lim) => (
                          <li key={lim}>{lim}</li>
                        ))}
                      </ul>
                      {previewSnapshot.reviewerNotes && (
                        <p className="text-[11.5px] mt-2 px-2.5 py-1.5" style={{ backgroundColor: 'var(--surface-secondary)', borderRadius: '4px' }}>
                          <strong>Reviewer Notes:</strong> {previewSnapshot.reviewerNotes}
                        </p>
                      )}
                    </section>
                  )}
                </article>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: RESEARCH ANALYTICS */}
      {tab === 'analytics' && analytics && (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="overflow-x-auto" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
            <SectionHeader
              title="Stored Research Analytics (Derived Exclusively from Saved Records)"
              rightSlot={<span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-muted)' }}>UPDATED {analytics.generatedAtIso.slice(0, 19)}Z</span>}
            />
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                  <th className="px-4 py-2 font-medium">Stored Experiments</th>
                  <th className="px-4 py-2 font-medium">Benchmarks</th>
                  <th className="px-4 py-2 font-medium">Unresolved Sampled Cases</th>
                  <th className="px-4 py-2 font-medium">False Recommendation Rate (Valid Only)</th>
                  <th className="px-4 py-2 font-medium">Missed Simulated Shift Rate (Valid Only)</th>
                </tr>
              </thead>
              <tbody className="font-mono-tech tabular-nums text-[12px]">
                <tr>
                  <td className="px-4 py-3">{analytics.experimentCount} ({analytics.presetCount} preset / {analytics.savedCount} saved)</td>
                  <td className="px-4 py-3">{analytics.benchmarkCount}</td>
                  <td className="px-4 py-3">{analytics.unresolvedCases.display}</td>
                  <td className="px-4 py-3" style={{ color: 'var(--accent-cyan)' }}>{analytics.falseRecommendationRate.display}</td>
                  <td className="px-4 py-3" style={{ color: 'var(--accent-cyan)' }}>{analytics.missedSimulatedShiftRate.display}</td>
                </tr>
              </tbody>
            </table>
            <div
              className="px-4 py-2 font-mono-tech text-[10.5px] flex flex-wrap items-center gap-x-4 gap-y-1"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                borderTop: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>ALL SAMPLED: {analytics.sampleSize ?? 0}</span>
              <span>AVAILABLE STREAMS: {analytics.availableStreams ?? 0}</span>
              <span>VALID OBS: {analytics.validObservations ?? 0}</span>
              <span>UNAVAILABLE: {analytics.unavailableObservations ?? 0}</span>
              <span>OBSTRUCTED: {analytics.obstructedObservations ?? 0}</span>
              <span>EXCLUDED OBS: {analytics.excludedObservations ?? 0}</span>
              <span>INCORRECT REC: {analytics.incorrectRecommendations ?? 0}</span>
              <span>CORRECT UNCERTAINTY: {analytics.correctUncertaintyResponses ?? 0}</span>
              <span>UNIT: {analytics.evaluationUnit ?? 'Valid unobstructed sampled frames'}</span>
              <span>RULE VERSION: {analytics.ruleVersion ?? 'optialign-rules-v0.4.0'}</span>
              <span>SOURCE: {analytics.datasetSource ?? 'SYNTHETIC_ONLY'}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-3 h-80 flex flex-col" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
              <div className="text-[11px] font-semibold uppercase tracking-wider mb-2">Scenario Distribution Across Stored Experiments</div>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.scenarioDistribution} margin={{ top: 8, right: 12, left: 0, bottom: 26 }}>
                    <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                      height={46}
                      tick={{ fill: '#A1ADB7', fontSize: 9.5 }}
                      stroke="#303941"
                    />
                    <YAxis allowDecimals={false} tick={{ fill: '#A1ADB7', fontSize: 10 }} stroke="#303941" width={32} />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#20272E', border: '1px solid #414D58', borderRadius: '4px', fontSize: '11px' }} />
                    <Bar dataKey="count" name="Experiments" fill="#61C8D5" isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-3 h-72 flex flex-col" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
              <div className="text-[11px] font-semibold tracking-wider mb-2">
                <span className="uppercase">Stored Experiment Peak Offset Trend</span> (µrad)
              </div>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.experimentTrends} margin={{ top: 8, right: 48, left: 4, bottom: 4 }}>
                    <CartesianGrid stroke="#20272E" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="experimentId" tick={{ fill: '#A1ADB7', fontSize: 9.5, fontFamily: 'IBM Plex Mono' }} stroke="#303941" />
                    <YAxis tick={{ fill: '#A1ADB7', fontSize: 10, fontFamily: 'IBM Plex Mono' }} stroke="#303941" unit=" µrad" width={62} />
                    <RechartsTooltip contentStyle={{ backgroundColor: '#20272E', border: '1px solid #414D58', borderRadius: '4px', fontSize: '11px' }} />
                    <Line type="monotone" dataKey="peakOffsetUrad" name="Peak |Δθ| (µrad)" stroke="#E3AF64" strokeWidth={1.75} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {analytics.comparisonSummaries.length > 0 && (
            <div style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
              <SectionHeader title="Stored Benchmark Comparison Summaries" />
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11.5px]">
                  <thead>
                    <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      <th className="px-3 py-2">Run ID</th>
                      <th className="px-3 py-2">Mode / Seed</th>
                      <th className="px-3 py-2">Method A False Corr</th>
                      <th className="px-3 py-2">Method B False Corr</th>
                      <th className="px-3 py-2">Method A Missed Shift</th>
                      <th className="px-3 py-2">Method B Missed Shift</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-tech tabular-nums">
                    {analytics.comparisonSummaries.map((c) => (
                      <tr key={c.id} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                        <td className="px-3 py-2" style={{ color: 'var(--accent-cyan)' }}>{c.id}</td>
                        <td className="px-3 py-2">{c.mode} · {c.seed}</td>
                        <td className="px-3 py-2">{c.methodAFalseCorrection}</td>
                        <td className="px-3 py-2">{c.methodBFalseCorrection}</td>
                        <td className="px-3 py-2">{c.methodAMissedShift}</td>
                        <td className="px-3 py-2">{c.methodBMissedShift}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: REPORT ARCHIVE */}
      {tab === 'archive' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 shrink-0"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[180px] max-w-xs flex-1">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="search"
                  value={archiveQuery}
                  onChange={(e) => setArchiveQuery(e.target.value)}
                  placeholder="Search report ID, title, exp ID..."
                  className="w-full h-7 pl-8 pr-2 text-[12px]"
                  style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
                />
              </div>

              <select
                aria-label="Filter reports by type"
                value={archiveType}
                onChange={(e) => setArchiveType(e.target.value as 'all' | ReportType)}
                className="h-7 px-2 text-[11.5px]"
                style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
              >
                <option value="all">All Types</option>
                <option value="single">Single Experiment</option>
                <option value="comparative">Comparative Benchmark</option>
                <option value="failure">Failure Analysis</option>
              </select>

              <input
                type="date"
                aria-label="Archive date from"
                value={archiveFrom}
                onChange={(e) => setArchiveFrom(e.target.value)}
                className="h-7 px-2 font-mono-tech text-[11px]"
                style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
              />
              <input
                type="date"
                aria-label="Archive date to"
                value={archiveTo}
                onChange={(e) => setArchiveTo(e.target.value)}
                className="h-7 px-2 font-mono-tech text-[11px]"
                style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}
              />
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4">
            {filteredArchive.length === 0 ? (
              <div className="p-8 text-center max-w-md mx-auto mt-6" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                <div className="text-[13px] font-semibold mb-1">No Saved Report Snapshots</div>
                <p className="text-[12px] mb-3" style={{ color: 'var(--text-secondary)' }}>
                  Use "Save Snapshot" in Generate &amp; Preview to preserve an immutable report record.
                </p>
                <Button size="sm" variant="primary" onClick={() => setTab('generate')}>
                  Create Report
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto" style={{ backgroundColor: 'var(--surface-primary)', border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead>
                    <tr style={{ backgroundColor: 'var(--surface-secondary)', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      <th className="px-3 py-2 font-medium">Report ID</th>
                      <th className="px-3 py-2 font-medium">Title</th>
                      <th className="px-3 py-2 font-medium">Type</th>
                      <th className="px-3 py-2 font-medium">Experiments</th>
                      <th className="px-3 py-2 font-medium">Created</th>
                      <th className="px-3 py-2 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredArchive.map((r) => {
                      const isRen = renamingId === r.id;
                      return (
                        <tr key={r.id} style={{ borderBottom: '1px solid var(--border-muted)' }}>
                          <td className="px-3 py-2 font-mono-tech text-[11px]" style={{ color: 'var(--accent-cyan)' }}>{r.id}</td>
                          <td className="px-3 py-2">
                            {isRen ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  className="h-6 px-2 text-[12px] w-52"
                                  style={{ backgroundColor: 'var(--surface-secondary)', border: '1px solid var(--accent-cyan-border)', borderRadius: '4px' }}
                                />
                                <Button
                                  size="xs"
                                  variant="primary"
                                  disabled={isReviewer}
                                  onClick={async () => {
                                    if (backendStatus === 'connected') {
                                      const updated = await renameReportApi(r.id, renameDraft);
                                      setArchive((prev) => prev.map((x) => (x.id === r.id ? updated : x)));
                                    } else {
                                      setArchive((prev) => prev.map((x) => (x.id === r.id ? { ...x, title: renameDraft } : x)));
                                    }
                                    setRenamingId(null);
                                  }}
                                >
                                  <Check size={11} />
                                </Button>
                                <Button size="xs" variant="ghost" onClick={() => setRenamingId(null)}>
                                  <X size={11} />
                                </Button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 font-medium">
                                <span>{r.title}</span>
                                {!isReviewer && (
                                  <button
                                    type="button"
                                    aria-label={`Rename ${r.id}`}
                                    onClick={() => {
                                      setRenamingId(r.id);
                                      setRenameDraft(r.title);
                                    }}
                                    className="opacity-65 hover:opacity-100 cursor-pointer"
                                  >
                                    <Pencil size={11} />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono-tech uppercase text-[11px]">{r.reportType}</td>
                          <td className="px-3 py-2 font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {r.sourceExperimentIds.join(', ') || 'None'}
                          </td>
                          <td className="px-3 py-2 font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {r.createdAt.slice(0, 10)}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="xs"
                                variant="default"
                                onClick={() => {
                                  setPreviewSnapshot(r);
                                  setSavedReportId(r.id);
                                  setTab('generate');
                                }}
                              >
                                Open
                              </Button>
                              <Button size="xs" variant="primary" onClick={() => void handleDownloadPdf(r)}>
                                PDF
                              </Button>
                              <Button size="xs" variant="default" onClick={() => handleDownloadCsv(r)}>
                                CSV
                              </Button>
                              <Button size="xs" variant="ghost" onClick={() => handleDownloadJson(r)}>
                                JSON
                              </Button>
                              <Button size="xs" variant="default" onClick={() => void handleDownloadEvidencePackage(r)}>
                                Evidence
                              </Button>
                              {!isReviewer && (
                                <Button
                                  size="xs"
                                  variant="ghost"
                                  onClick={() => setPendingDelete(r)}
                                  style={{ color: 'var(--status-error)' }}
                                  aria-label={`Delete report ${r.id}`}
                                >
                                  <Trash2 size={12} />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Saved Report Snapshot"
        description={
          pendingDelete
            ? `Permanently delete archived report "${pendingDelete.title}" (${pendingDelete.id})?`
            : ''
        }
        confirmLabel="Delete Report"
        onCancel={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete) {
            if (backendStatus === 'connected') {
              await deleteReportApi(pendingDelete.id);
            }
            setArchive((prev) => prev.filter((x) => x.id !== pendingDelete.id));
            if (savedReportId === pendingDelete.id) setSavedReportId(null);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
