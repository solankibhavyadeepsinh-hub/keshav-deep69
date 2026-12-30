import React from 'react';
import {
  getAlgorithmDescriptor,
  SIMULATION_ALGORITHM_OPTIONS,
  type SimulationAlgorithmMode,
} from '../../utils/simulationEngineSelector';
import { Tooltip } from './Tooltip';

interface AlgorithmSelectorProps {
  value: SimulationAlgorithmMode;
  onChange: (mode: SimulationAlgorithmMode) => void;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
}

export const AlgorithmSelector: React.FC<AlgorithmSelectorProps> = ({
  value,
  onChange,
  disabled = false,
  compact = false,
  id = 'simulation-algorithm-selector',
}) => {
  const activeDesc = getAlgorithmDescriptor(value);

  return (
    <Tooltip
      content={`${activeDesc.label} (${activeDesc.ruleVersion}) — ${activeDesc.tradeoffNote}`}
      side="bottom"
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <label
          htmlFor={id}
          className={`${compact ? 'hidden xl:inline' : 'inline'} text-[11px] uppercase tracking-wider shrink-0`}
          style={{ color: 'var(--text-muted)' }}
        >
          Engine
        </label>
        <select
          id={id}
          aria-label="Simulation decision algorithm"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value as SimulationAlgorithmMode)}
          className="font-mono-tech h-7 px-2 text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-70"
          style={{
            backgroundColor: 'var(--surface-secondary)',
            border:
              value === 'v2.2-65'
                ? '1px solid var(--accent-cyan-border)'
                : '1px solid var(--border-subtle)',
            borderRadius: '4px',
            color: value === 'v2.2-65' ? 'var(--accent-cyan)' : 'var(--text-primary)',
          }}
        >
          {SIMULATION_ALGORITHM_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {compact ? opt.shortLabel : opt.label}
            </option>
          ))}
        </select>
      </div>
    </Tooltip>
  );
};
