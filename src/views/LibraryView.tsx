import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Eye,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { EDUCATIONAL_SCENARIOS, SYNTHETIC_PROJECTS } from '../data/syntheticExperiments';
import { useWorkspace } from '../state/WorkspaceContext';
import { ExperimentRecord } from '../types/optialign';
import { buildExperimentCsv } from '../utils/exportCsv';
import {
  DEFAULT_SIMULATION_RULE_VERSION,
  getAlgorithmDescriptor,
  isLegacyRuleVersion,
  LEGACY_V1_RULE_VERSION,
  resolveHistoricalAlgorithmVersion,
} from '../utils/simulationEngineSelector';

export const LibraryView: React.FC = () => {
  const {
    experiments,
    activeExperiment,
    selectExperiment,
    saveExperimentSnapshot,
    renameExperiment,
    toggleFavorite,
    deleteExperiment,
    setCompareLeftId,
    setCompareRightId,
    setActiveNav,
    backendStatus,
    backendError,
    isLoadingBackend,
    refreshFromBackend,
    pendingMigrationRecords,
    migrateLocalToBackend,
    isReviewer,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'preset' | 'saved' | 'favorites'>('all');
  const [scenarioFilter, setScenarioFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [pendingDelete, setPendingDelete] = useState<ExperimentRecord | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [migrationBannerMsg, setMigrationBannerMsg] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return experiments.filter((exp) => {
      if (filterMode === 'preset' && !exp.isPreset) return false;
      if (filterMode === 'saved' && exp.isPreset) return false;
      if (filterMode === 'favorites' && !exp.isFavorite) return false;
      if (scenarioFilter !== 'all' && exp.profile.scenario !== scenarioFilter) return false;

      const createdDate = (exp.createdAt ?? '').slice(0, 10);
      if (dateFrom && createdDate < dateFrom) return false;
      if (dateTo && createdDate > dateTo) return false;

      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        exp.id.toLowerCase().includes(q) ||
        exp.name.toLowerCase().includes(q) ||
        exp.profile.scenario.toLowerCase().includes(q) ||
        (exp.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [dateFrom, dateTo, experiments, filterMode, query, scenarioFilter]);

  const handleExportJson = (exp: ExperimentRecord) => {
    const histRule = resolveHistoricalAlgorithmVersion(
      exp.algorithmVersion ?? exp.profile.algorithmVersion,
      exp.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
    );
    const isLegacy = isLegacyRuleVersion(histRule);
    const modeLabel = isLegacy
      ? `Legacy V1 (${LEGACY_V1_RULE_VERSION})`
      : getAlgorithmDescriptor(histRule).shortLabel;
    const payload = {
      schema: 'optialign.synthetic.experiment.v6',
      phase: 'phase-13a-attribution-safe',
      algorithmMode: modeLabel,
      algorithmVersion: histRule,
      isLegacyAlgorithm: isLegacy,
      disclaimer: 'Synthetic educational dataset. No physical hardware telemetry.',
      experiment: {
        ...exp,
        algorithmVersion: histRule,
        isLegacyAlgorithm: isLegacy,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exp.id.toLowerCase()}-synthetic.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = (exp: ExperimentRecord) => {
    const csv = buildExperimentCsv(exp);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exp.id.toLowerCase()}-observations.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMigrate = async () => {
    const count = await migrateLocalToBackend();
    setMigrationBannerMsg(`Migrated ${count} browser-saved synthetic run(s) safely to SQLite.`);
  };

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
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              Experiment Library — Archive &amp; Management
            </h1>
            <ProvenanceTag provenance="simulated-input" />
            <span
              className="font-mono-tech text-[10px] px-1.5 py-0.5"
              style={{
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
                color: backendStatus === 'connected' ? 'var(--status-nominal)' : 'var(--status-warning)',
              }}
            >
              {backendStatus === 'connected' ? 'SQLITE SYNCED' : 'LOCAL FALLBACK'}
            </span>
          </div>
          <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Search, filter, favorite, compare, replay, rename, and export synthetic experiments.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="default"
            onClick={() => void refreshFromBackend()}
            disabled={isLoadingBackend}
          >
            <RefreshCw size={12} />
            <span>{isLoadingBackend ? 'Syncing...' : 'Sync DB'}</span>
          </Button>
          {!isReviewer && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                saveExperimentSnapshot(true);
              }}
            >
              <Copy size={13} />
              <span>Snapshot Active Run</span>
            </Button>
          )}
        </div>
      </div>

      {isReviewer && (
        <div
          className="px-4 py-2 text-[11.5px] shrink-0"
          style={{
            backgroundColor: 'var(--status-warning-dim)',
            borderBottom: '1px solid var(--status-warning-border)',
            color: 'var(--status-warning)',
          }}
        >
          PRESENTATION REVIEWER MODE (READ-ONLY): Viewing, replay, comparison selection, and CSV/JSON export are permitted. Saving, renaming, favoriting, and deleting records are restricted to Operators.
        </div>
      )}

      {/* Safe Browser Storage Migration Banner & Error Strip */}
      {!isReviewer && pendingMigrationRecords.length > 0 && backendStatus === 'connected' && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[12px] shrink-0"
          style={{
            backgroundColor: 'var(--accent-cyan-dim)',
            borderBottom: '1px solid var(--accent-cyan-border)',
          }}
        >
          <span style={{ color: 'var(--text-primary)' }}>
            <Database size={13} className="inline mr-1.5" style={{ color: 'var(--accent-cyan)' }} />
            Detected <strong>{pendingMigrationRecords.length}</strong> browser-stored synthetic run(s) not yet in SQLite. Existing browser records will not be deleted or overwritten.
          </span>
          <Button size="xs" variant="primary" onClick={() => void handleMigrate()}>
            Migrate to SQLite
          </Button>
        </div>
      )}

      {migrationBannerMsg && (
        <div
          className="flex items-center justify-between px-4 py-1.5 text-[11.5px] shrink-0"
          style={{
            backgroundColor: 'var(--status-nominal-dim)',
            borderBottom: '1px solid var(--status-nominal-border)',
            color: 'var(--status-nominal)',
          }}
        >
          <span>{migrationBannerMsg}</span>
          <button type="button" onClick={() => setMigrationBannerMsg(null)} className="cursor-pointer">
            <X size={13} />
          </button>
        </div>
      )}

      {backendError && (
        <div
          className="flex items-center justify-between px-4 py-1.5 text-[11.5px] shrink-0"
          style={{
            backgroundColor: 'var(--status-warning-dim)',
            borderBottom: '1px solid var(--status-warning-border)',
            color: 'var(--status-warning)',
          }}
        >
          <span>{backendError}</span>
          <Button size="xs" variant="default" onClick={() => void refreshFromBackend()}>
            Retry
          </Button>
        </div>
      )}

      {/* Filter Toolbar (Search, Scenario, Date From/To, Status/Favorites) */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 shrink-0"
        style={{
          backgroundColor: 'var(--surface-secondary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:flex-1 min-w-0">
          <div className="relative w-full sm:w-56 sm:max-w-xs sm:flex-1">
            <Search
              size={13}
              strokeWidth={1.75}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ID, name, notes..."
              aria-label="Filter synthetic experiments"
              className="w-full h-7 pl-8 pr-2.5 text-[12px]"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            />
          </div>

          <select
            aria-label="Filter by scenario"
            value={scenarioFilter}
            onChange={(e) => setScenarioFilter(e.target.value)}
            className="h-7 px-2 text-[11.5px] cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <option value="all">All Scenarios</option>
            {EDUCATIONAL_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <label className="hidden md:inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-7 px-1.5 font-mono-tech text-[11px]"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            />
          </label>

          <label className="hidden md:inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-7 px-1.5 font-mono-tech text-[11px]"
              style={{
                backgroundColor: 'var(--surface-primary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            />
          </label>
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          {(
            [
              { id: 'all', label: `All (${experiments.length})` },
              { id: 'favorites', label: 'Favorites' },
              { id: 'preset', label: 'Presets' },
              { id: 'saved', label: 'Saved' },
            ] as const
          ).map((f) => (
            <Button
              key={f.id}
              size="xs"
              variant={filterMode === f.id ? 'primary' : 'default'}
              onClick={() => setFilterMode(f.id)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Structured Table */}
      <div className="flex-1 overflow-auto p-4">
        {filtered.length === 0 ? (
          <div
            className="p-8 text-center max-w-md mx-auto mt-8"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <div className="text-[13px] font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
              No matching synthetic experiments
            </div>
            <p className="text-[12px] mb-3" style={{ color: 'var(--text-secondary)' }}>
              Adjust your search, scenario, date, or favorite filter to view experiments.
            </p>
            <Button
              size="sm"
              onClick={() => {
                setQuery('');
                setFilterMode('all');
                setScenarioFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
            >
              Reset Filters
            </Button>
          </div>
        ) : (
          <div
            className="overflow-x-auto"
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    borderBottom: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="px-2.5 py-2 font-medium w-8 text-center">Fav</th>
                  <th className="px-3 py-2 font-medium">Run ID</th>
                  <th className="px-3 py-2 font-medium">Experiment Name</th>
                  <th className="px-3 py-2 font-medium">Scenario</th>
                  <th className="px-3 py-2 font-medium text-right">Peak |Δθ|</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium text-center">Compare</th>
                  <th className="px-3 py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => {
                  const isCurrent = exp.id === activeExperiment.id;
                  const proj =
                    SYNTHETIC_PROJECTS.find((p) => p.id === exp.projectId) ?? SYNTHETIC_PROJECTS[0];
                  const peakErr = Math.max(...exp.frames.map((f) => f.totalAngularErrUrad));
                  const histRule = resolveHistoricalAlgorithmVersion(
                    exp.algorithmVersion ?? exp.profile.algorithmVersion,
                    exp.isPreset ? DEFAULT_SIMULATION_RULE_VERSION : LEGACY_V1_RULE_VERSION,
                  );
                  const isLegacy = isLegacyRuleVersion(histRule);
                  const badgeText = isLegacy
                    ? 'V0.4 · LEGACY'
                    : getAlgorithmDescriptor(histRule).id.toUpperCase();
                  const isRenaming = renamingId === exp.id;
                  return (
                    <tr
                      key={exp.id}
                      style={{
                        backgroundColor: isCurrent ? 'var(--surface-secondary)' : 'transparent',
                        borderBottom: '1px solid var(--border-muted)',
                      }}
                    >
                      <td className="px-2.5 py-2.5 text-center">
                        <button
                          type="button"
                          disabled={isReviewer}
                          onClick={() => toggleFavorite(exp.id)}
                          aria-label={exp.isFavorite ? `Unfavorite ${exp.id}` : `Favorite ${exp.id}`}
                          className="p-1 cursor-pointer hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed"
                          style={{
                            color: exp.isFavorite ? 'var(--status-warning)' : 'var(--text-muted)',
                          }}
                        >
                          <Star
                            size={13}
                            strokeWidth={1.75}
                            fill={exp.isFavorite ? '#E3AF64' : 'none'}
                          />
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tech text-[11px] whitespace-nowrap" style={{ color: 'var(--accent-cyan)' }}>
                        <div>{exp.id}</div>
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {proj.code}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {isRenaming ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              aria-label="Rename experiment"
                              className="h-6 px-2 text-[12px] w-56"
                              style={{
                                backgroundColor: 'var(--surface-primary)',
                                border: '1px solid var(--accent-cyan-border)',
                                borderRadius: '4px',
                              }}
                            />
                            <Button
                              size="xs"
                              variant="primary"
                              onClick={() => {
                                renameExperiment(exp.id, renameDraft);
                                setRenamingId(null);
                              }}
                              aria-label="Confirm rename"
                            >
                              <Check size={11} />
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => setRenamingId(null)}
                              aria-label="Cancel rename"
                            >
                              <X size={11} />
                            </Button>
                          </div>
                        ) : (
                          <>
                            <div className="font-medium flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                              <span>{exp.name}</span>
                              {!exp.isPreset && !isReviewer && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingId(exp.id);
                                    setRenameDraft(exp.name);
                                  }}
                                  aria-label={`Rename ${exp.id}`}
                                  className="p-0.5 cursor-pointer opacity-65 hover:opacity-100"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  <Pencil size={11} />
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] truncate max-w-md" style={{ color: 'var(--text-secondary)' }}>
                              {exp.createdAt.slice(0, 10)} · {exp.notes}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-tech text-[11px] uppercase whitespace-nowrap">
                        {exp.profile.scenario.replace('-', ' ')} · {exp.profile.durationSec}s
                      </td>
                      <td className="px-3 py-2.5 font-mono-tech text-right tabular-nums whitespace-nowrap">
                        {peakErr.toFixed(1)} µrad
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1 whitespace-nowrap">
                          <span
                            className="font-mono-tech text-[10px] px-1.5 py-0.5 whitespace-nowrap"
                            style={{
                              backgroundColor: 'var(--surface-secondary)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '4px',
                              color: exp.isPreset ? 'var(--text-secondary)' : 'var(--status-nominal)',
                            }}
                          >
                            {exp.isPreset ? 'PRESET' : 'SAVED'}
                          </span>
                          <span
                            className="font-mono-tech text-[10px] px-1.5 py-0.5 whitespace-nowrap"
                            style={{
                              backgroundColor: isLegacy
                                ? 'var(--status-warning-dim)'
                                : 'var(--surface-secondary)',
                              border: isLegacy
                                ? '1px solid var(--status-warning-border)'
                                : '1px solid var(--accent-cyan-border)',
                              borderRadius: '4px',
                              color: isLegacy ? 'var(--status-warning)' : 'var(--accent-cyan)',
                            }}
                            title={
                              isLegacy
                                ? `Historical Legacy V1 (${histRule}) — preserved separately from V2.2`
                                : histRule
                            }
                          >
                            {badgeText}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => {
                              setCompareLeftId(exp.id);
                              setActiveNav('comparison');
                            }}
                            title="Use as Before (A) in Comparison"
                          >
                            A
                          </Button>
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => {
                              setCompareRightId(exp.id);
                              setActiveNav('comparison');
                            }}
                            title="Use as After (B) in Comparison"
                          >
                            B
                          </Button>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="xs"
                            variant="primary"
                            onClick={() => selectExperiment(exp.id, 'replay')}
                          >
                            <Play size={11} />
                            <span>Replay</span>
                          </Button>
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => {
                              selectExperiment(exp.id, 'inspect');
                              setActiveNav('workspace');
                            }}
                          >
                            <Eye size={11} />
                            <span>Open</span>
                          </Button>
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => handleExportCsv(exp)}
                            aria-label={`Export ${exp.id} CSV`}
                            title="Export synthetic observations as CSV"
                          >
                            <Download size={11} />
                            <span>CSV</span>
                          </Button>
                          <Button
                            size="xs"
                            variant="default"
                            onClick={() => handleExportJson(exp)}
                            aria-label={`Export ${exp.id} JSON`}
                            title="Export JSON"
                          >
                            <span className="font-mono-tech text-[10px]">JSON</span>
                          </Button>
                          {!exp.isPreset && !isReviewer && (
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => setPendingDelete(exp)}
                              aria-label={`Delete ${exp.id}`}
                              style={{ color: 'var(--status-error)' }}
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

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Saved Synthetic Run"
        description={
          pendingDelete
            ? `Permanently remove "${pendingDelete.name}" (${pendingDelete.id}) from SQLite and browser storage? Preset runs remain unaffected.`
            : ''
        }
        confirmLabel="Delete Run"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteExperiment(pendingDelete.id);
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
