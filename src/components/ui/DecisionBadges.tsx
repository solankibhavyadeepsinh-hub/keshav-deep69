import React from 'react';
import type { DecisionState, EvidenceState } from '../../types/optialign';

const DECISION_STYLE: Record<
  DecisionState,
  { color: string; bg: string; border: string }
> = {
  HOLD: {
    color: 'var(--status-nominal)',
    bg: 'var(--status-nominal-dim)',
    border: 'var(--status-nominal-border)',
  },
  'CORRECTION SUGGESTED': {
    color: 'var(--accent-cyan)',
    bg: 'var(--accent-cyan-dim)',
    border: 'var(--accent-cyan-border)',
  },
  VERIFY: {
    color: 'var(--status-warning)',
    bg: 'var(--status-warning-dim)',
    border: 'var(--status-warning-border)',
  },
  INSPECT: {
    color: 'var(--status-warning)',
    bg: 'var(--status-warning-dim)',
    border: 'var(--status-warning-border)',
  },
  'NO DATA': {
    color: 'var(--status-error)',
    bg: 'var(--status-error-dim)',
    border: 'var(--status-error-border)',
  },
};

const EVIDENCE_STYLE: Record<
  EvidenceState,
  { color: string; bg: string; border: string }
> = {
  'Sufficient evidence': {
    color: 'var(--status-nominal)',
    bg: 'var(--status-nominal-dim)',
    border: 'var(--status-nominal-border)',
  },
  'Limited evidence': {
    color: 'var(--status-warning)',
    bg: 'var(--status-warning-dim)',
    border: 'var(--status-warning-border)',
  },
  'Conflicting observations': {
    color: 'var(--status-warning)',
    bg: 'var(--status-warning-dim)',
    border: 'var(--status-warning-border)',
  },
  'Insufficient data': {
    color: 'var(--status-error)',
    bg: 'var(--status-error-dim)',
    border: 'var(--status-error-border)',
  },
};

export const DecisionStateBadge: React.FC<{ state: DecisionState }> = ({ state }) => {
  const s = DECISION_STYLE[state];
  return (
    <span
      className="font-mono-tech inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase whitespace-nowrap"
      style={{
        color: s.color,
        backgroundColor: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: '4px',
        lineHeight: 1.2,
      }}
    >
      {state}
    </span>
  );
};

export const EvidenceStateBadge: React.FC<{ state: EvidenceState }> = ({ state }) => {
  const s = EVIDENCE_STYLE[state];
  return (
    <span
      className="font-mono-tech inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium tracking-wide whitespace-nowrap"
      style={{
        color: s.color,
        backgroundColor: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: '4px',
        lineHeight: 1.2,
      }}
    >
      {state}
    </span>
  );
};
