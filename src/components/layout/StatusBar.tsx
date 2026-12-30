import React from 'react';
import { IS_REMOTE_BACKEND } from '../../api/optialignApi';
import { useWorkspace } from '../../state/WorkspaceContext';

export const StatusBar: React.FC = () => {
  const {
    playbackState,
    currentFrame,
    activeExperiment,
    appVersion,
    storageStatus,
    backendStatus,
    authMode,
    currentUser,
    lastSyncedAtIso,
    retryBackendConnection,
  } = useWorkspace();

  const stateDisplay =
    playbackState === 'running'
      ? 'WORKSPACE: RUNNING (SYNTHETIC)'
      : playbackState === 'replay'
        ? 'WORKSPACE: REPLAYING (SYNTHETIC)'
        : playbackState === 'frozen'
          ? `WORKSPACE: FROZEN @ ${currentFrame.tSec.toFixed(1)} s`
          : `WORKSPACE: PAUSED @ ${currentFrame.tSec.toFixed(1)} s`;

  const stateColor =
    playbackState === 'running' || playbackState === 'replay'
      ? 'var(--status-nominal)'
      : playbackState === 'frozen'
        ? 'var(--accent-cyan)'
        : 'var(--status-warning)';

  const storageLabel =
    storageStatus === 'synced'
      ? 'LOCAL STORAGE: SYNCED'
      : storageStatus === 'unsaved'
        ? 'LOCAL STORAGE: UNSAVED EDITS'
        : 'LOCAL STORAGE: UNAVAILABLE';

  const storageColor =
    storageStatus === 'synced'
      ? 'var(--text-secondary)'
      : storageStatus === 'unsaved'
        ? 'var(--status-warning)'
        : 'var(--status-error)';

  const dbEngineLabel = IS_REMOTE_BACKEND ? 'POSTGRES LIVE' : 'SQLITE LIVE';
  const offlineLabel = IS_REMOTE_BACKEND ? 'GUEST SANDBOX (BROWSER ONLY)' : 'OFFLINE LOCAL MODE';
  const backendLabel =
    backendStatus === 'connected' && authMode === 'authenticated'
      ? `${dbEngineLabel} (${currentUser?.role.toUpperCase() ?? 'AUTH'})`
      : backendStatus === 'connecting'
        ? 'BACKEND: CONNECTING'
        : backendStatus === 'error'
          ? 'BACKEND: ERROR (RETRY)'
          : lastSyncedAtIso
            ? `OFFLINE · CACHED @ ${lastSyncedAtIso.slice(11, 19)}Z`
            : offlineLabel;

  const backendColor =
    backendStatus === 'connected' && authMode === 'authenticated'
      ? 'var(--status-nominal)'
      : backendStatus === 'connecting'
        ? 'var(--accent-cyan)'
        : 'var(--status-warning)';

  return (
    <footer
      className="font-mono-tech flex items-center justify-between gap-3 px-3 shrink-0 text-[10px] tracking-wide select-none overflow-hidden"
      style={{
        height: 'var(--statusbar-height)',
        backgroundColor: 'var(--surface-primary)',
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-secondary)',
      }}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate" style={{ color: stateColor }}>
          <span
            className="w-1.5 h-1.5 shrink-0"
            style={{ backgroundColor: stateColor, borderRadius: '1px' }}
          />
          <span className="truncate">{stateDisplay}</span>
        </span>

        <span className="hidden sm:inline" style={{ color: 'var(--border-strong)' }}>
          |
        </span>

        <span className="hidden sm:inline truncate">
          EXP ID: <strong className="font-medium" style={{ color: 'var(--text-primary)' }}>{activeExperiment.id}</strong>
        </span>

        <span className="hidden md:inline" style={{ color: 'var(--border-strong)' }}>
          |
        </span>

        <span className="hidden md:inline truncate">
          SOURCE: {activeExperiment.sourceLabel}
        </span>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => void retryBackendConnection()}
          title="Check FastAPI SQLite backend connection"
          className="inline-flex items-center gap-1.5 cursor-pointer hover:underline"
          style={{ color: backendColor }}
        >
          <span
            className="w-1.5 h-1.5"
            style={{ backgroundColor: backendColor, borderRadius: '1px' }}
          />
          {backendLabel}
        </button>

        <span className="hidden lg:inline" style={{ color: 'var(--border-strong)' }}>
          |
        </span>

        <span className="hidden lg:inline" style={{ color: storageColor }}>
          {storageLabel}
        </span>
        <span className="hidden sm:inline" style={{ color: 'var(--border-strong)' }}>
          |
        </span>
        <span style={{ color: 'var(--text-muted)' }}>{appVersion}</span>
      </div>
    </footer>
  );
};
