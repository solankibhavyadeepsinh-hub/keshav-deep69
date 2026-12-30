import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  LogIn,
  LogOut,
  Maximize2,
  Menu,
  Presentation,
  Save,
  Settings,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import { AlgorithmSelector } from '../ui/AlgorithmSelector';
import { Button } from '../ui/Button';
import { Tooltip } from '../ui/Tooltip';

export const TopBar: React.FC = () => {
  const {
    projects,
    activeProject,
    selectProject,
    activeExperiment,
    updateActiveExperimentName,
    activeAlgorithmMode,
    setActiveAlgorithmMode,
    saveExperimentSnapshot,
    storageStatus,
    focusMode,
    setFocusMode,
    presentationMode,
    setPresentationMode,
    activeNav,
    setActiveNav,
    setMobileNavOpen,
    setMobileInspectorOpen,
    mobileInspectorOpen,
    currentUser,
    isReviewer,
    authMode,
    signOut,
    openSignInPrompt,
    openLandingSurface,
  } = useWorkspace();

  const [savedNotice, setSavedNotice] = useState(false);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const handleSave = () => {
    saveExperimentSnapshot(false);
    setSavedNotice(true);
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setSavedNotice(false), 1600);
  };

  return (
    <header
      className="flex items-center justify-between gap-2 px-2.5 sm:px-3 shrink-0 select-none overflow-hidden"
      style={{
        height: 'var(--topbar-height)',
        backgroundColor: 'var(--surface-primary)',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      {/* Left: Mobile Nav Trigger + Geometric Wordmark + Project Selector */}
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="lg:hidden inline-flex items-center justify-center w-7 h-7 shrink-0 cursor-pointer"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '4px',
            color: 'var(--text-primary)',
          }}
          aria-label="Open navigation menu"
        >
          <Menu size={15} strokeWidth={1.75} />
        </button>

        {/* Original OptiAlign Geometric Wordmark (returns to Landing Overview) */}
        <Tooltip content="Return to OptiAlign Overview Landing Page" side="bottom">
          <button
            type="button"
            onClick={openLandingSurface}
            className="flex items-center gap-2 pr-2 cursor-pointer focus:outline-none hover:opacity-90"
            style={{ borderRight: '1px solid var(--border-subtle)' }}
            aria-label="Return to OptiAlign Overview"
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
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
              <line x1="12" y1="5" x2="12" y2="19" stroke="#A1ADB7" strokeWidth="1" strokeDasharray="2 2" />
              <circle cx="12" cy="12" r="3.5" stroke="#E6EBEF" strokeWidth="1.25" />
              <circle cx="12" cy="12" r="1.2" fill="#61C8D5" />
            </svg>
            <div className="flex items-baseline gap-1.5">
              <span
                className="text-[13px] font-semibold tracking-[0.12em] uppercase"
                style={{ color: 'var(--text-primary)' }}
              >
                OPTIALIGN
              </span>
              <span
                className="hidden sm:inline font-mono-tech text-[10px] tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                FSO
              </span>
            </div>
          </button>
        </Tooltip>

        {/* Project Selector */}
        <div className="hidden md:flex items-center gap-1.5">
          <label
            htmlFor="project-selector"
            className="hidden xl:inline text-[11px] uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Project
          </label>
          <select
            id="project-selector"
            value={activeProject.id}
            onChange={(e) => selectProject(e.target.value)}
            className="font-mono-tech h-7 px-2 text-[11px] whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              color: 'var(--text-primary)',
            }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.linkSpanKm} km ({p.wavelengthNm} nm)
              </option>
            ))}
          </select>
        </div>

        {/* Experiment Name */}
        <div className="hidden sm:flex items-center gap-1.5 min-w-0">
          <span
            className="hidden xl:inline text-[11px] uppercase tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            Run
          </span>
          <input
            type="text"
            value={activeExperiment.name}
            disabled={isReviewer}
            onChange={(e) => updateActiveExperimentName(e.target.value)}
            aria-label="Active experiment name"
            className="h-7 px-2 text-[12px] font-medium min-w-[140px] max-w-[290px] w-full truncate focus:outline-none disabled:opacity-70"
            style={{
              backgroundColor: 'var(--surface-secondary)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '4px',
              color: 'var(--text-primary)',
            }}
          />
        </div>
        <span
          className="sm:hidden font-mono-tech text-[10px] truncate min-w-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          {activeExperiment.id}
        </span>
      </div>

      {/* Right: Engine Selector + SIMULATION Label + Mode Toggles + Save + Settings */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden lg:flex items-center">
          <AlgorithmSelector
            value={activeAlgorithmMode}
            onChange={setActiveAlgorithmMode}
            compact
            id="topbar-algorithm-selector"
          />
        </div>

        {/* Clearly visible SIMULATION label */}
        <Tooltip
          content="Phase 1 operates exclusively on synthetic educational datasets. No physical optical hardware is connected."
          side="bottom"
        >
          <span
            className="font-mono-tech inline-flex items-center gap-1.5 h-6 px-2 text-[10px] font-semibold tracking-wider uppercase select-none"
            style={{
              backgroundColor: 'var(--status-warning-dim)',
              color: 'var(--status-warning)',
              border: '1px solid var(--status-warning-border)',
              borderRadius: '4px',
            }}
          >
            <span
              className="w-1.5 h-1.5"
              style={{ backgroundColor: 'var(--status-warning)', borderRadius: '1px' }}
            />
            <span className="hidden sm:inline">SIMULATION MODE</span>
            <span className="sm:hidden">SIMULATION</span>
          </span>
        </Tooltip>

        <div className="hidden sm:flex items-center gap-1.5">
          <Tooltip content="Focus Mode: hide sidebars and bottom panel (Esc to exit)" side="bottom">
            <Button
              size="sm"
              variant={focusMode ? 'primary' : 'default'}
              active={focusMode}
              onClick={() => {
                setPresentationMode(false);
                setFocusMode(!focusMode);
              }}
              aria-pressed={focusMode}
            >
              <Maximize2 size={13} strokeWidth={1.75} />
              <span className="hidden xl:inline">Focus</span>
            </Button>
          </Tooltip>

          <Tooltip content="Presentation Mode: reviewer-oriented demonstration layout" side="bottom">
            <Button
              size="sm"
              variant={presentationMode ? 'primary' : 'default'}
              active={presentationMode}
              onClick={() => {
                setFocusMode(false);
                setPresentationMode(!presentationMode);
              }}
              aria-pressed={presentationMode}
            >
              <Presentation size={13} strokeWidth={1.75} />
              <span className="hidden xl:inline">Present</span>
            </Button>
          </Tooltip>
        </div>

        <Button
          size="sm"
          variant={storageStatus === 'unsaved' && !isReviewer ? 'primary' : 'default'}
          disabled={isReviewer}
          onClick={handleSave}
          aria-label="Save experiment snapshot"
        >
          {savedNotice ? (
            <>
              <Check size={13} strokeWidth={2} style={{ color: 'var(--status-nominal)' }} />
              <span className="hidden md:inline">Saved</span>
            </>
          ) : (
            <>
              <Save size={13} strokeWidth={1.75} />
              <span className="hidden md:inline">Save</span>
            </>
          )}
        </Button>

        {currentUser ? (
          <div className="hidden md:flex items-center gap-1">
            <span
              className="font-mono-tech inline-flex items-center gap-1 h-6 px-2 text-[10px] uppercase"
              style={{
                backgroundColor: isReviewer
                  ? 'var(--status-warning-dim)'
                  : 'var(--accent-cyan-dim)',
                color: isReviewer ? 'var(--status-warning)' : 'var(--accent-cyan)',
                border: isReviewer
                  ? '1px solid var(--status-warning-border)'
                  : '1px solid var(--accent-cyan-border)',
                borderRadius: '4px',
              }}
              title={
                isReviewer
                  ? 'Presentation Reviewer Mode (read-only)'
                  : `Signed in as Operator (${currentUser.displayName})`
              }
            >
              <Shield size={11} />
              <span>{isReviewer ? `REVIEWER · ${currentUser.username}` : currentUser.username}</span>
            </span>
            <Tooltip content="Sign out of local workstation session" side="bottom">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void signOut()}
                aria-label="Sign out"
              >
                <LogOut size={13} strokeWidth={1.75} />
              </Button>
            </Tooltip>
          </div>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => void openSignInPrompt()}
            aria-label="Sign in to SQLite backend"
            className="hidden sm:inline-flex"
          >
            <LogIn size={13} strokeWidth={1.75} />
            <span className="hidden sm:inline">
              {authMode === 'offline-local' ? 'Sign In' : 'Auth'}
            </span>
          </Button>
        )}

        {activeNav === 'workspace' && !focusMode && !presentationMode && (
          <Button
            size="sm"
            variant="default"
            className="lg:hidden"
            onClick={() => setMobileInspectorOpen(!mobileInspectorOpen)}
            aria-label="Toggle inspector drawer"
          >
            <SlidersHorizontal size={13} strokeWidth={1.75} />
          </Button>
        )}

        <Tooltip content="Workspace Settings" side="bottom">
          <Button
            size="sm"
            variant="ghost"
            active={activeNav === 'settings'}
            onClick={() => {
              setFocusMode(false);
              setPresentationMode(false);
              setActiveNav('settings');
            }}
            aria-label="Open settings"
          >
            <Settings size={14} strokeWidth={1.75} />
          </Button>
        </Tooltip>
      </div>
    </header>
  );
};
