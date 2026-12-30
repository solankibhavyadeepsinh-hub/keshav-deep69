import React from 'react';
import { DataProvenance } from '../../types/optialign';

interface ProvenanceTagProps {
  provenance: DataProvenance;
  compact?: boolean;
}

const LABELS: Record<DataProvenance, { text: string; short: string; color: string; bg: string; border: string }> = {
  'simulated-input': {
    text: 'SIMULATED INPUT',
    short: 'SIM INPUT',
    color: 'var(--accent-cyan)',
    bg: 'var(--accent-cyan-dim)',
    border: 'var(--accent-cyan-border)',
  },
  'proposed-performance': {
    text: 'PROPOSED PERFORMANCE',
    short: 'PROPOSED',
    color: 'var(--status-warning)',
    bg: 'var(--status-warning-dim)',
    border: 'var(--status-warning-border)',
  },
  'measured-unavailable': {
    text: 'MEASURED: UNAVAILABLE',
    short: 'NO HW DATA',
    color: 'var(--text-secondary)',
    bg: 'var(--surface-secondary)',
    border: 'var(--border-subtle)',
  },
  unavailable: {
    text: 'UNAVAILABLE',
    short: 'UNAVAILABLE',
    color: 'var(--text-muted)',
    bg: 'var(--surface-secondary)',
    border: 'var(--border-subtle)',
  },
};

export const ProvenanceTag: React.FC<ProvenanceTagProps> = ({ provenance, compact = false }) => {
  const cfg = LABELS[provenance];
  return (
    <span
      className="font-mono-tech inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium tracking-wider uppercase select-none whitespace-nowrap"
      style={{
        color: cfg.color,
        backgroundColor: cfg.bg,
        border: `1px solid ${cfg.border}`,
        borderRadius: '4px',
        lineHeight: 1.2,
      }}
    >
      {compact ? cfg.short : cfg.text}
    </span>
  );
};
