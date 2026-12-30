import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import { API_HOST_LABEL, IS_REMOTE_BACKEND } from '../../api/optialignApi';
import { Button } from '../ui/Button';
import { useWorkspace } from '../../state/WorkspaceContext';

export const AuthScreen: React.FC = () => {
  const {
    authMode,
    authError,
    authStatus,
    completeFirstRunSetup,
    signIn,
    enterOfflineMode,
    openLandingSurface,
    appVersion,
  } = useWorkspace();

  const isSetup = authMode === 'setup-required';

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedUser = username.trim();
    if (!trimmedUser) {
      setLocalError('Username is required.');
      return;
    }

    if (isSetup) {
      if (trimmedUser.length < 3) {
        setLocalError('Operator username must be at least 3 characters.');
        return;
      }
      if (!displayName.trim()) {
        setLocalError('Display name is required.');
        return;
      }
      if (password.length < 8) {
        setLocalError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      await completeFirstRunSetup({
        username: trimmedUser,
        displayName: displayName.trim(),
        password,
      });
      setSubmitting(false);
      return;
    }

    if (!password) {
      setLocalError('Password is required.');
      return;
    }

    setSubmitting(true);
    await signIn({ username: trimmedUser, password });
    setSubmitting(false);
  };

  const displayedError = localError ?? authError;

  return (
    <div
      className="min-h-screen w-screen flex flex-col items-center justify-center p-4"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <div
        className="w-full max-w-md"
        style={{
          backgroundColor: 'var(--surface-primary)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '4px',
        }}
      >
        {/* Instrument Header */}
        <div
          className="px-5 py-4 flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="2"
                y="2"
                width="20"
                height="20"
                rx="3"
                stroke="#303941"
                strokeWidth="1.25"
                fill="#0D1115"
              />
              <line x1="4" y1="12" x2="20" y2="12" stroke="#61C8D5" strokeWidth="1.5" />
              <line
                x1="12"
                y1="5"
                x2="12"
                y2="19"
                stroke="#A1ADB7"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle cx="12" cy="12" r="3.5" stroke="#E6EBEF" strokeWidth="1.25" />
              <circle cx="12" cy="12" r="1.2" fill="#61C8D5" />
            </svg>
            <div>
              <div className="text-[13px] font-semibold tracking-[0.12em] uppercase">
                OPTIALIGN
              </div>
              <div className="font-mono-tech text-[10px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                {IS_REMOTE_BACKEND ? 'HOSTED ACCESS' : 'LOCAL ACCESS'} · {appVersion}
              </div>
            </div>
          </div>

          <span
            className="font-mono-tech px-2 py-0.5 text-[10px] font-semibold uppercase"
            style={{
              backgroundColor: 'var(--status-warning-dim)',
              color: 'var(--status-warning)',
              border: '1px solid var(--status-warning-border)',
              borderRadius: '4px',
            }}
          >
            SYNTHETIC
          </span>
        </div>

        {/* Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              {isSetup ? (
                <ShieldCheck size={16} style={{ color: 'var(--accent-cyan)' }} />
              ) : (
                <KeyRound size={16} style={{ color: 'var(--accent-cyan)' }} />
              )}
              <h1 className="text-[15px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                {isSetup
                  ? 'First-Run Operator Account Setup'
                  : IS_REMOTE_BACKEND
                    ? 'Sign In to OptiAlign Workspace'
                    : 'Sign In to Local Workstation'}
              </h1>
            </div>
            <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
              {isSetup
                ? 'No local accounts exist in SQLite yet. Create the primary Operator account with a password you choose (no default credentials).'
                : `Authenticate as Operator or read-only Reviewer. Sessions expire after ${authStatus?.sessionTtlHours ?? 8} hours.`}
            </p>
          </div>

          {displayedError && (
            <div
              role="alert"
              className="px-3 py-2 text-[12px]"
              style={{
                backgroundColor: 'var(--status-error-dim)',
                border: '1px solid var(--status-error-border)',
                borderRadius: '4px',
                color: 'var(--status-error)',
              }}
            >
              {displayedError}
            </div>
          )}

          <div className="space-y-3 text-[12px]">
            <div>
              <label
                htmlFor="auth-username"
                className="block text-[11px] uppercase tracking-wider mb-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isSetup ? 'e.g. opti.operator' : 'Operator or Reviewer username'}
                className="w-full h-8 px-2.5 text-[12.5px] font-mono-tech focus:outline-none"
                style={{
                  backgroundColor: 'var(--surface-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '4px',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="auth-displayname"
                  className="block text-[11px] uppercase tracking-wider mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Display Name
                </label>
                <input
                  id="auth-displayname"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Research Engineer"
                  className="w-full h-8 px-2.5 text-[12.5px] focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}

            <div>
              <label
                htmlFor="auth-password"
                className="block text-[11px] uppercase tracking-wider mb-1"
                style={{ color: 'var(--text-secondary)' }}
              >
                Password {isSetup ? '(min. 8 characters)' : ''}
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-8 px-2.5 pr-9 text-[12.5px] focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-[11px] uppercase tracking-wider mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full h-8 px-2.5 text-[12.5px] focus:outline-none"
                  style={{
                    backgroundColor: 'var(--surface-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            )}
          </div>

          <div className="pt-1 flex flex-col gap-2">
            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full justify-center h-8"
            >
              {submitting
                ? 'Verifying...'
                : isSetup
                  ? 'Create Operator Account & Enter Workspace'
                  : 'Sign In'}
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={enterOfflineMode}
              className="w-full justify-center h-8 text-[11.5px]"
            >
              <WifiOff size={13} />
              <span>
                {IS_REMOTE_BACKEND
                  ? 'Continue in Guest Simulation Mode (Browser Only)'
                  : 'Continue in Offline Local Mode (No SQLite Sync)'}
              </span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={openLandingSurface}
              className="w-full justify-center h-8 text-[11.5px]"
            >
              <ArrowLeft size={13} />
              <span>Back to Research Overview</span>
            </Button>
          </div>

          <div
            className="pt-3 text-[11px] leading-relaxed"
            style={{
              borderTop: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            Argon2id password hashing and session verification run on{' '}
            <code className="font-mono-tech">{API_HOST_LABEL}</code>. Guest Simulation stays in
            your browser only and never accesses protected cloud records or databases without sign-in.
          </div>
        </form>
      </div>
    </div>
  );
};
