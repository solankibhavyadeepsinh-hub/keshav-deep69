import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Database,
  Download,
  Lock,
  RefreshCw,
  RotateCcw,
  Shield,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  API_HOST_LABEL,
  AuditLogEntry,
  BackupBundle,
  createUserApi,
  downloadSqliteBackupBlobApi,
  exportBackupFromApi,
  fetchSystemHealthDetailsApi,
  listAuditLogsApi,
  listUsersApi,
  restoreBackupToApi,
  SystemHealthDetails,
  UserAccount,
  UserRole,
} from '../api/optialignApi';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ProvenanceTag } from '../components/ui/ProvenanceTag';
import { SectionHeader } from '../components/ui/SectionHeader';
import { useWorkspace } from '../state/WorkspaceContext';

export const SettingsView: React.FC = () => {
  const {
    preferences,
    updatePreferences,
    experiments,
    storageStatus,
    storageMessage,
    resetLocalStorage,
    backendStatus,
    authMode,
    currentUser,
    isReviewer,
    lastSyncedAtIso,
    refreshFromBackend,
    appVersion,
  } = useWorkspace();

  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingBundle, setPendingBundle] = useState<BackupBundle | null>(null);
  const [conflictMode, setConflictMode] = useState<'skip' | 'overwrite'>('skip');
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // System Health, Users & Audit Log state
  const [healthDetails, setHealthDetails] = useState<SystemHealthDetails | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('reviewer');
  const [newPassword, setNewPassword] = useState('');
  const [userNotice, setUserNotice] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState('all');
  const [auditResultFilter, setAuditResultFilter] = useState('all');

  const savedCount = experiments.filter((e) => !e.isPreset).length;

  const loadSystemDiagnostics = useCallback(async () => {
    if (backendStatus !== 'connected' || authMode !== 'authenticated') {
      setHealthDetails(null);
      setAuditLogs([]);
      setUsers([]);
      return;
    }
    setHealthLoading(true);
    setHealthError(null);
    try {
      const hd = await fetchSystemHealthDetailsApi();
      setHealthDetails(hd);
      if (currentUser?.role === 'operator') {
        const [uList, logs] = await Promise.all([
          listUsersApi(),
          listAuditLogsApi({
            limit: 60,
            action: auditActionFilter,
            result: auditResultFilter,
          }),
        ]);
        setUsers(uList);
        setAuditLogs(logs);
      }
    } catch (err) {
      setHealthError((err as Error).message);
    } finally {
      setHealthLoading(false);
    }
  }, [auditActionFilter, auditResultFilter, authMode, backendStatus, currentUser?.role]);

  useEffect(() => {
    void loadSystemDiagnostics();
  }, [loadSystemDiagnostics]);

  const handleDownloadSqliteBackup = async () => {
    setBackupError(null);
    try {
      const blob = await downloadSqliteBackupBlobApi();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `optialign-backup-${new Date().toISOString().slice(0, 10)}.db`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupNotice('Verified SQLite .db backup downloaded (PRAGMA integrity_check passed).');
      void loadSystemDiagnostics();
    } catch (err) {
      setBackupError(`SQLite backup failed: ${(err as Error).message}`);
    }
  };

  const handleExportJsonBackup = async () => {
    setBackupError(null);
    try {
      const bundle: BackupBundle =
        backendStatus === 'connected' && !isReviewer
          ? await exportBackupFromApi()
          : {
              schemaVersion: 'optialign.backup.v1',
              exportedAtIso: new Date().toISOString(),
              dataSource: 'synthetic_only',
              experiments,
              benchmarks: [],
              preferences,
            };
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `optialign-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupNotice(`Exported backup bundle (${bundle.experiments.length} experiments).`);
      void loadSystemDiagnostics();
    } catch (err) {
      setBackupError((err as Error).message);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    setBackupNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupBundle;
      if (!parsed || parsed.dataSource !== 'synthetic_only' || !Array.isArray(parsed.experiments)) {
        throw new Error('Invalid OptiAlign backup JSON structure.');
      }
      setPendingBundle(parsed);
    } catch (err) {
      setBackupError(`Backup validation failed: ${(err as Error).message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBundle) return;
    setBackupError(null);
    try {
      if (backendStatus !== 'connected') {
        throw new Error('Backend SQLite connection is required for database backup restore.');
      }
      const res = await restoreBackupToApi(pendingBundle, conflictMode, true);
      await refreshFromBackend();
      await loadSystemDiagnostics();
      setBackupNotice(
        `Restore complete: ${res.importedExperiments} experiments, ${res.importedBenchmarks} benchmarks, ${res.skippedDuplicates.length} duplicates skipped.`,
      );
    } catch (err) {
      setBackupError(`Restore failed: ${(err as Error).message}`);
    } finally {
      setPendingBundle(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError(null);
    setUserNotice(null);
    if (!newUsername.trim() || !newDisplayName.trim() || newPassword.length < 8) {
      setUserError('Username, display name, and minimum 8-character password are required.');
      return;
    }
    try {
      const created = await createUserApi({
        username: newUsername.trim(),
        displayName: newDisplayName.trim(),
        role: newRole,
        password: newPassword,
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setUserNotice(`Created local ${created.role} account '${created.username}'.`);
      await loadSystemDiagnostics();
    } catch (err) {
      setUserError((err as Error).message);
    }
  };

  const duplicateCount = pendingBundle
    ? pendingBundle.experiments.filter((b) => experiments.some((e) => e.id === b.id)).length
    : 0;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
      <div
        className="px-4 py-3 shrink-0"
        style={{
          backgroundColor: 'var(--surface-primary)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <h1 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
          System Health, Access Control, Backup &amp; Settings
        </h1>
        <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
          Monitor offline readiness, local SQLite integrity, audit logs, user roles, backup verification, and display preferences.
        </p>
      </div>

      <div className="p-4 max-w-6xl w-full mx-auto space-y-4">
        {isReviewer && (
          <div
            className="px-3 py-2 text-[12px]"
            style={{
              backgroundColor: 'var(--status-warning-dim)',
              border: '1px solid var(--status-warning-border)',
              borderRadius: '4px',
              color: 'var(--status-warning)',
            }}
          >
            PRESENTATION REVIEWER MODE (READ-ONLY): System Health is visible below. Settings persistence, user provisioning, backup exports/restores, and audit log administration require an Operator session.
          </div>
        )}

        {/* System Health */}
        <div
          style={{
            backgroundColor: 'var(--surface-primary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
          }}
        >
          <SectionHeader
            title="System Health & Offline Readiness"
            rightSlot={
              <Button
                size="xs"
                variant="default"
                disabled={healthLoading}
                onClick={() => void loadSystemDiagnostics()}
              >
                <RefreshCw size={11} />
                <span>{healthLoading ? 'Checking...' : 'Refresh'}</span>
              </Button>
            }
          />
          <div className="p-4 space-y-3 text-[12px]">
            {healthError && (
              <div
                className="px-3 py-2 text-[11.5px]"
                style={{
                  backgroundColor: 'var(--status-error-dim)',
                  border: '1px solid var(--status-error-border)',
                  borderRadius: '4px',
                  color: 'var(--status-error)',
                }}
              >
                {healthError}
              </div>
            )}

            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden"
              style={{
                backgroundColor: 'var(--border-subtle)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '4px',
              }}
            >
              {[
                {
                  label: 'Backend API',
                  value:
                    backendStatus === 'connected' && authMode === 'authenticated'
                      ? `ONLINE (${API_HOST_LABEL})`
                      : 'DISCONNECTED',
                  tone:
                    backendStatus === 'connected' && authMode === 'authenticated'
                      ? 'var(--status-nominal)'
                      : 'var(--status-warning)',
                },
                {
                  label:
                    healthDetails?.dbEngine === 'postgresql'
                      ? 'PostgreSQL Connectivity'
                      : 'SQLite Connectivity',
                  value: healthDetails
                    ? healthDetails.dbOk && healthDetails.dbIntegrityOk
                      ? healthDetails.dbEngine === 'postgresql'
                        ? 'OK · POSTGRES CONNECTED'
                        : 'OK · QUICK CHECK PASS'
                      : 'DEGRADED'
                    : 'LOCAL BROWSER CACHE',
                  tone: healthDetails?.dbOk ? 'var(--status-nominal)' : 'var(--status-warning)',
                },
                {
                  label: 'Application Version',
                  value: healthDetails?.appVersion ?? appVersion,
                  tone: 'var(--text-primary)',
                },
                {
                  label: 'Offline Asset Bundle',
                  value: 'LOCAL FONTS + VITE UI',
                  tone: 'var(--accent-cyan)',
                },
                {
                  label:
                    healthDetails?.dbEngine === 'postgresql'
                      ? 'Managed Database Storage'
                      : 'SQLite Storage',
                  value: healthDetails
                    ? `${(healthDetails.dbSizeBytes / 1024).toFixed(1)} KB (${healthDetails.experimentCount} runs, ${healthDetails.reportCount} rpts)`
                    : `${savedCount} local saved runs`,
                  tone: 'var(--text-primary)',
                },
                {
                  label: 'Last Verified Backup',
                  value: healthDetails?.lastSuccessfulBackupIso
                    ? `${healthDetails.lastSuccessfulBackupIso.slice(0, 16)}Z (${healthDetails.lastBackupType?.toUpperCase() ?? ''})`
                    : 'NONE RECORDED',
                  tone: healthDetails?.lastBackupVerified
                    ? 'var(--status-nominal)'
                    : 'var(--status-warning)',
                },
                {
                  label: 'Active Session',
                  value: currentUser
                    ? `${currentUser.username} (${currentUser.role.toUpperCase()})`
                    : 'UNAUTHENTICATED LOCAL',
                  tone: currentUser ? 'var(--accent-cyan)' : 'var(--status-warning)',
                },
                {
                  label: 'Last Live Sync',
                  value: lastSyncedAtIso ? `${lastSyncedAtIso.slice(11, 19)}Z` : 'NOT SYNCED',
                  tone: 'var(--text-secondary)',
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="p-3"
                  style={{ backgroundColor: 'var(--surface-secondary)' }}
                >
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    {m.label}
                  </div>
                  <div className="font-mono-tech text-[11px] font-medium mt-1 break-words" style={{ color: m.tone }}>
                    {m.value}
                  </div>
                </div>
              ))}
            </div>

            {healthDetails && (
              <div>
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  <Activity size={12} />
                  <span>Recent Application Errors ({healthDetails.recentErrors.length})</span>
                </div>
                {healthDetails.recentErrors.length === 0 ? (
                  <div
                    className="px-3 py-2 text-[11px] font-mono-tech"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                      color: 'var(--text-muted)',
                    }}
                  >
                    No recent backend errors recorded in SQLite.
                  </div>
                ) : (
                  <div
                    className="divide-y divide-[#242B32] text-[11px] font-mono-tech"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  >
                    {healthDetails.recentErrors.map((err) => (
                      <div key={err.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--status-error)' }}>
                          [{err.source}] {err.message}
                        </span>
                        <span style={{ color: 'var(--text-muted)' }}>{err.timestampIso.slice(0, 19)}Z</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Local User Roles & Presentation Reviewer Provisioning */}
        {currentUser?.role === 'operator' && backendStatus === 'connected' && (
          <div
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <SectionHeader
              title="Local Users & Presentation Reviewer Mode Accounts"
              rightSlot={
                <span className="font-mono-tech text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  ARGON2ID · LOCAL SQLITE
                </span>
              }
            />
            <div className="p-4 space-y-4 text-[12px]">
              <form onSubmit={(e) => void handleCreateUser(e)} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <div>
                  <label htmlFor="new-user-name" className="block text-[10px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                    Username
                  </label>
                  <input
                    id="new-user-name"
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="reviewer.demo"
                    className="w-full h-7 px-2 font-mono-tech text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="new-user-display" className="block text-[10px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                    Display Name
                  </label>
                  <input
                    id="new-user-display"
                    type="text"
                    value={newDisplayName}
                    onChange={(e) => setNewDisplayName(e.target.value)}
                    placeholder="External Reviewer"
                    className="w-full h-7 px-2 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="new-user-role" className="block text-[10px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                    Role
                  </label>
                  <select
                    id="new-user-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full h-7 px-2 font-mono-tech text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  >
                    <option value="reviewer">Reviewer (Read-Only)</option>
                    <option value="operator">Operator (Full)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="new-user-pass" className="block text-[10px] uppercase mb-1" style={{ color: 'var(--text-muted)' }}>
                    Password (8+ chars)
                  </label>
                  <input
                    id="new-user-pass"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-7 px-2 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  />
                </div>
                <Button type="submit" size="sm" variant="primary" className="h-7 justify-center">
                  <UserPlus size={12} />
                  <span>Add User</span>
                </Button>
              </form>

              {userNotice && (
                <div
                  className="px-3 py-1.5 text-[11.5px]"
                  style={{
                    backgroundColor: 'var(--status-nominal-dim)',
                    border: '1px solid var(--status-nominal-border)',
                    borderRadius: '4px',
                    color: 'var(--status-nominal)',
                  }}
                >
                  {userNotice}
                </div>
              )}
              {userError && (
                <div
                  className="px-3 py-1.5 text-[11.5px]"
                  style={{
                    backgroundColor: 'var(--status-error-dim)',
                    border: '1px solid var(--status-error-border)',
                    borderRadius: '4px',
                    color: 'var(--status-error)',
                  }}
                >
                  {userError}
                </div>
              )}

              <div className="overflow-x-auto" style={{ border: '1px solid var(--border-subtle)', borderRadius: '4px' }}>
                <table className="w-full text-left border-collapse text-[11.5px]">
                  <thead style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}>
                    <tr>
                      <th className="px-3 py-1.5 font-medium">Username</th>
                      <th className="px-3 py-1.5 font-medium">Display Name</th>
                      <th className="px-3 py-1.5 font-medium">Role</th>
                      <th className="px-3 py-1.5 font-medium">Last Login</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#242B32]">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-3 py-1.5 font-mono-tech">{u.username}</td>
                        <td className="px-3 py-1.5">{u.displayName}</td>
                        <td className="px-3 py-1.5 font-mono-tech uppercase text-[10.5px]">
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5"
                            style={{
                              borderRadius: '4px',
                              backgroundColor:
                                u.role === 'reviewer'
                                  ? 'var(--status-warning-dim)'
                                  : 'var(--accent-cyan-dim)',
                              color:
                                u.role === 'reviewer' ? 'var(--status-warning)' : 'var(--accent-cyan)',
                            }}
                          >
                            <Shield size={10} />
                            {u.role}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 font-mono-tech text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                          {u.lastLoginAt ? `${u.lastLoginAt.slice(0, 19)}Z` : 'Never'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Audit History */}
        {currentUser?.role === 'operator' && backendStatus === 'connected' && (
          <div
            style={{
              backgroundColor: 'var(--surface-primary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
            }}
          >
            <SectionHeader
              title="Audit History (Non-Credential Activity Log)"
              rightSlot={
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Filter audit action"
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    className="h-6 px-1.5 font-mono-tech text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  >
                    <option value="all">All Actions</option>
                    <option value="AUTH_LOGIN">AUTH_LOGIN</option>
                    <option value="AUTH_LOGOUT">AUTH_LOGOUT</option>
                    <option value="EXPERIMENT_SAVE">EXPERIMENT_SAVE</option>
                    <option value="EXPERIMENT_DELETE">EXPERIMENT_DELETE</option>
                    <option value="EXPERIMENT_EXPORT">EXPERIMENT_EXPORT</option>
                    <option value="REPORT_GENERATE">REPORT_GENERATE</option>
                    <option value="REPORT_EXPORT">REPORT_EXPORT</option>
                    <option value="BACKUP_SQLITE">BACKUP_SQLITE</option>
                    <option value="BACKUP_RESTORE">BACKUP_RESTORE</option>
                    <option value="SETTINGS_UPDATE">SETTINGS_UPDATE</option>
                    <option value="ACCESS_DENIED">ACCESS_DENIED</option>
                  </select>
                  <select
                    aria-label="Filter audit result"
                    value={auditResultFilter}
                    onChange={(e) => setAuditResultFilter(e.target.value)}
                    className="h-6 px-1.5 font-mono-tech text-[10.5px]"
                    style={{
                      backgroundColor: 'var(--surface-secondary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '4px',
                    }}
                  >
                    <option value="all">All Results</option>
                    <option value="SUCCESS">SUCCESS</option>
                    <option value="DENIED">DENIED</option>
                    <option value="ERROR">ERROR</option>
                  </select>
                </div>
              }
            />
            <div className="max-h-60 overflow-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead style={{ backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)' }}>
                  <tr>
                    <th className="px-3 py-1.5 font-medium">Timestamp</th>
                    <th className="px-3 py-1.5 font-medium">Actor</th>
                    <th className="px-3 py-1.5 font-medium">Action</th>
                    <th className="px-3 py-1.5 font-medium">Result</th>
                    <th className="px-3 py-1.5 font-medium">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#242B32]">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-1.5 font-mono-tech whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {log.timestampIso.slice(0, 19)}Z
                      </td>
                      <td className="px-3 py-1.5 font-mono-tech whitespace-nowrap">
                        {log.actorUsername} ({log.actorRole})
                      </td>
                      <td className="px-3 py-1.5 font-mono-tech whitespace-nowrap" style={{ color: 'var(--accent-cyan)' }}>
                        {log.action}
                      </td>
                      <td
                        className="px-3 py-1.5 font-mono-tech whitespace-nowrap"
                        style={{
                          color:
                            log.result === 'SUCCESS'
                              ? 'var(--status-nominal)'
                              : log.result === 'DENIED'
                                ? 'var(--status-warning)'
                                : 'var(--status-error)',
                        }}
                      >
                        {log.result}
                      </td>
                      <td className="px-3 py-1.5" style={{ color: 'var(--text-secondary)' }}>
                        {log.detail}
                      </td>
                    </tr>
                  ))}
                  {auditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center" style={{ color: 'var(--text-muted)' }}>
                        No audit entries matching filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Display & Accessibility */}
        <div
          style={{
            backgroundColor: 'var(--surface-primary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
          }}
        >
          <SectionHeader title="Display & Accessibility" />
          <div className="divide-y divide-[#242B32] text-[12px]">
            {(
              [
                {
                  key: 'showGrid',
                  label: 'Optical Coordinate Grid',
                  desc: 'Show 24px/96px instrument grid behind the optical schematic.',
                },
                {
                  key: 'showAnnotations',
                  label: 'Engineering Callout Annotations',
                  desc: 'Display Z-axis distance ticks, channel plane labels, and synthetic observation block.',
                },
                {
                  key: 'showVectorOverlay',
                  label: 'FSM Compensation Vector Overlay',
                  desc: 'Draw proposed counter-steering arrow indicator on transmitter mirror.',
                },
                {
                  key: 'reducedMotion',
                  label: 'Reduced Motion Mode',
                  desc: 'Minimize UI transitions regardless of OS reduced-motion setting.',
                },
                {
                  key: 'navExpanded',
                  label: 'Expand Left Navigation Rail',
                  desc: 'Keep text labels visible alongside navigation icons on desktop.',
                },
              ] as const
            ).map((item) => {
              const checked = preferences[item.key];
              return (
                <div key={item.key} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                      {item.label}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {item.desc}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    onClick={() => updatePreferences({ [item.key]: !checked })}
                    className="inline-flex items-center gap-2 h-7 px-2 cursor-pointer shrink-0"
                    style={{
                      borderRadius: '4px',
                      backgroundColor: checked ? 'var(--accent-cyan-dim)' : 'var(--surface-secondary)',
                      border: checked
                        ? '1px solid var(--accent-cyan-border)'
                        : '1px solid var(--border-subtle)',
                    }}
                  >
                    <span
                      className="inline-flex items-center w-6 h-3.5 p-0.5 transition-colors"
                      style={{
                        borderRadius: '2px',
                        backgroundColor: checked ? 'var(--accent-cyan)' : 'var(--border-strong)',
                        justifyContent: checked ? 'flex-end' : 'flex-start',
                      }}
                    >
                      <span
                        className="w-2.5 h-2.5"
                        style={{ backgroundColor: '#0D1115', borderRadius: '1px' }}
                      />
                    </span>
                    <span
                      className="font-mono-tech text-[10.5px] font-medium w-6 text-left"
                      style={{ color: checked ? 'var(--accent-cyan)' : 'var(--text-secondary)' }}
                    >
                      {checked ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Backup & Restore */}
        <div
          style={{
            backgroundColor: 'var(--surface-primary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
          }}
        >
          <SectionHeader
            title="Backup & Restore (Verified SQLite + JSON)"
            rightSlot={
              <span
                className="font-mono-tech text-[10px]"
                style={{
                  color: backendStatus === 'connected' ? 'var(--status-nominal)' : 'var(--status-warning)',
                }}
              >
                {backendStatus === 'connected' ? 'BACKEND ONLINE' : 'BACKEND OFFLINE'}
              </span>
            }
          />
          <div className="p-4 space-y-3 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  Local Database &amp; Bundle Backup
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Export all persisted synthetic experiments, benchmarks, and settings or restore from a validated JSON backup. SQLite snapshots run PRAGMA integrity_check before download.
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {backendStatus === 'connected' &&
                  !isReviewer &&
                  healthDetails?.dbEngine !== 'postgresql' && (
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => void handleDownloadSqliteBackup()}
                  >
                    <Database size={12} />
                    <span>SQLite .db Backup</span>
                  </Button>
                )}
                <Button size="sm" variant="default" onClick={() => void handleExportJsonBackup()}>
                  <Download size={12} />
                  <span>JSON Backup</span>
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={isReviewer}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={12} />
                  <span>Restore JSON</span>
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => void handleFileSelected(e)}
                />
              </div>
            </div>

            <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              <span>Duplicate handling during restore:</span>
              <select
                aria-label="Restore duplicate handling mode"
                disabled={isReviewer}
                value={conflictMode}
                onChange={(e) => setConflictMode(e.target.value as 'skip' | 'overwrite')}
                className="h-6 px-2 font-mono-tech text-[11]"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                }}
              >
                <option value="skip">Skip existing IDs (Safe)</option>
                <option value="overwrite">Overwrite existing IDs (Requires confirmation)</option>
              </select>
            </div>

            {backupNotice && (
              <div
                className="px-3 py-2 text-[11.5px]"
                style={{
                  backgroundColor: 'var(--status-nominal-dim)',
                  border: '1px solid var(--status-nominal-border)',
                  borderRadius: '4px',
                  color: 'var(--status-nominal)',
                }}
              >
                {backupNotice}
              </div>
            )}

            {backupError && (
              <div
                className="px-3 py-2 text-[11.5px]"
                style={{
                  backgroundColor: 'var(--status-error-dim)',
                  border: '1px solid var(--status-error-border)',
                  borderRadius: '4px',
                  color: 'var(--status-error)',
                }}
              >
                {backupError}
              </div>
            )}
          </div>
        </div>

        {/* Local Storage & Persistence */}
        <div
          style={{
            backgroundColor: 'var(--surface-primary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
          }}
        >
          <SectionHeader title="Browser Fallback Storage" />
          <div className="p-4 flex flex-wrap items-center justify-between gap-4 text-[12px]">
            <div className="space-y-1">
              <div>
                Status:{' '}
                <span className="font-mono-tech uppercase" style={{ color: 'var(--accent-cyan)' }}>
                  {storageStatus}
                </span>{' '}
                · Saved Custom Runs: <span className="font-mono-tech">{savedCount}</span>
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {storageMessage ??
                  `Browser storage mirrors offline synthetic runs (${appVersion}).`}
              </div>
            </div>

            <Button
              size="sm"
              variant="danger"
              disabled={isReviewer}
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={13} />
              <span>Reset Browser Storage</span>
            </Button>
          </div>
        </div>

        {/* Future Hardware Boundaries */}
        <div
          style={{
            backgroundColor: 'var(--surface-primary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
          }}
        >
          <SectionHeader
            title="Out of Scope / Future Hardware Integration (Not Implemented)"
            rightSlot={<ProvenanceTag provenance="unavailable" compact />}
          />
          <div className="divide-y divide-[#242B32] text-[12px]">
            {[
              {
                name: 'Physical Hardware Telemetry Bus (FSM / QPD Drivers)',
                detail: 'Serial, EtherCAT, and UDP acquisition interfaces for live optical benches.',
              },
              {
                name: 'Automated Closed-Loop Hardware Dispatch',
                detail: 'Direct DAC command dispatch with hardware interlock safety validation.',
              },
            ].map((mod) => (
              <div key={mod.name} className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {mod.name}
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {mod.detail}
                  </div>
                </div>
                <span
                  className="font-mono-tech inline-flex items-center gap-1 px-2 py-0.5 text-[10px] shrink-0"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-muted)',
                  }}
                >
                  <Lock size={10} />
                  PLANNED
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title="Reset Browser Storage"
        description="This will remove locally cached browser copies and restore default browser preferences. SQLite backend records remain unaffected."
        confirmLabel="Reset Browser Cache"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          resetLocalStorage();
          setConfirmReset(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingBundle)}
        title="Confirm Backup Restore"
        description={
          pendingBundle
            ? `Validated backup bundle contains ${pendingBundle.experiments.length} experiment(s) and ${pendingBundle.benchmarks.length} benchmark(s) (${duplicateCount} matching existing IDs). Duplicate handling is set to "${conflictMode}". Proceed?`
            : ''
        }
        confirmLabel="Restore Backup"
        destructive={conflictMode === 'overwrite'}
        onCancel={() => setPendingBundle(null)}
        onConfirm={() => void handleConfirmRestore()}
      />
    </div>
  );
};
