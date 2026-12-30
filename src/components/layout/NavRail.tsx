import React from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Archive,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileText,
  FlaskConical,
  GitCompare,
  Scale,
  Settings,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import { NavSection } from '../../types/optialign';
import { Tooltip } from '../ui/Tooltip';

interface NavItem {
  id: NavSection;
  label: string;
  description: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    description: 'Central optical bench, inspector, and signal timeline',
    icon: Crosshair,
  },
  {
    id: 'simulation-lab',
    label: 'Simulation Lab',
    description: 'Configure synthetic disturbance and control parameters',
    icon: FlaskConical,
  },
  {
    id: 'comparison',
    label: 'Comparison & What-If',
    description: 'What-If snapshot comparison and Before & After runs',
    icon: GitCompare,
  },
  {
    id: 'judge-mode',
    label: 'Judge Mode',
    description: 'Blind Scenario Challenge with label-blind rule reasoning',
    icon: Scale,
  },
  {
    id: 'benchmark',
    label: 'Benchmark Lab',
    description: 'Comparative analysis: Brightness Baseline vs. Evidence-Guided',
    icon: BarChart3,
  },
  {
    id: 'library',
    label: 'Experiment Library',
    description: 'Replay and manage saved synthetic experiments',
    icon: Archive,
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Structured summary of synthetic observations',
    icon: FileText,
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Display preferences and local storage controls',
    icon: Settings,
  },
];

export const NavRail: React.FC = () => {
  const {
    activeNav,
    setActiveNav,
    preferences,
    updatePreferences,
    mobileNavOpen,
    setMobileNavOpen,
  } = useWorkspace();

  const expanded = preferences.navExpanded;

  const renderNavButton = (item: NavItem, showLabel: boolean) => {
    const Icon = item.icon;
    const isActive = activeNav === item.id;
    const button = (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          setActiveNav(item.id);
          setMobileNavOpen(false);
        }}
        aria-current={isActive ? 'page' : undefined}
        className={`relative flex items-center cursor-pointer transition-colors duration-150 ${
          showLabel ? 'w-full px-3 h-9 gap-2.5 justify-start' : 'w-11 h-10 justify-center mx-auto'
        }`}
        style={{
          borderRadius: '4px',
          backgroundColor: isActive ? 'var(--surface-active)' : 'transparent',
          color: isActive ? 'var(--accent-cyan)' : 'var(--text-secondary)',
          border: isActive ? '1px solid var(--border-strong)' : '1px solid transparent',
        }}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[2px]"
            style={{ backgroundColor: 'var(--accent-cyan)' }}
          />
        )}
        <Icon size={17} strokeWidth={1.7} />
        {showLabel && (
          <span
            className="text-[12px] font-medium truncate"
            style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }}
          >
            {item.label}
          </span>
        )}
      </button>
    );

    if (showLabel) return button;
    return (
      <Tooltip key={item.id} content={`${item.label} — ${item.description}`} side="right">
        {button}
      </Tooltip>
    );
  };

  return (
    <>
      {/* Desktop Navigation Rail (64px default, expandable to 204px) */}
      <nav
        aria-label="Primary navigation"
        className="hidden lg:flex flex-col justify-between shrink-0 py-2 select-none transition-[width] duration-150"
        style={{
          width: expanded ? 'var(--navrail-expanded-width)' : 'var(--navrail-width)',
          backgroundColor: 'var(--surface-primary)',
          borderRight: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex flex-col gap-1 px-1.5">
          {NAV_ITEMS.map((item) => renderNavButton(item, expanded))}
        </div>

        <div className="px-1.5 pt-2" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          <Tooltip content={expanded ? 'Collapse navigation rail' : 'Expand navigation labels'} side="right">
            <button
              type="button"
              onClick={() => updatePreferences({ navExpanded: !expanded })}
              aria-label={expanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
              className={`flex items-center cursor-pointer h-8 transition-colors duration-150 hover:brightness-125 ${
                expanded ? 'w-full px-3 justify-between' : 'w-11 justify-center mx-auto'
              }`}
              style={{
                borderRadius: '4px',
                backgroundColor: 'var(--surface-secondary)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {expanded && <span className="text-[11px]">Collapse</span>}
              {expanded ? (
                <ChevronLeft size={14} strokeWidth={1.75} />
              ) : (
                <ChevronRight size={14} strokeWidth={1.75} />
              )}
            </button>
          </Tooltip>
        </div>
      </nav>

      {/* Mobile/Tablet Slide-Over Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          style={{ backgroundColor: 'rgba(13, 17, 21, 0.72)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="w-64 h-full flex flex-col justify-between p-3"
            style={{
              backgroundColor: 'var(--surface-primary)',
              borderRight: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div
                className="flex items-center justify-between pb-3 mb-3"
                style={{ borderBottom: '1px solid var(--border-subtle)' }}
              >
                <span className="text-[12px] font-semibold tracking-widest uppercase">
                  OPTIALIGN NAVIGATION
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X size={16} strokeWidth={1.75} />
                </button>
              </div>
              <div className="flex flex-col gap-1">
                {NAV_ITEMS.map((item) => renderNavButton(item, true))}
              </div>
            </div>
            <div className="text-[11px] font-mono-tech" style={{ color: 'var(--text-muted)' }}>
              PHASE 1 · SYNTHETIC WORKSPACE
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}
    </>
  );
};
