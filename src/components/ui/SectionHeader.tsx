import React from 'react';
import { HelpCircle } from 'lucide-react';
import { Tooltip } from './Tooltip';

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  tooltip?: string;
  rightSlot?: React.ReactNode;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  tooltip,
  rightSlot,
}) => {
  return (
    <div
      className="flex items-center justify-between gap-2 px-3 py-2"
      style={{
        backgroundColor: 'var(--surface-secondary)',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className="text-[11px] font-semibold uppercase tracking-wider truncate"
          style={{ color: 'var(--text-primary)' }}
        >
          {title}
        </span>
        {tooltip && (
          <Tooltip content={tooltip} side="bottom">
            <span
              tabIndex={0}
              className="inline-flex items-center cursor-help"
              style={{ color: 'var(--text-muted)' }}
              aria-label={tooltip}
            >
              <HelpCircle size={12} strokeWidth={1.75} />
            </span>
          </Tooltip>
        )}
        {subtitle && (
          <span className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
            {subtitle}
          </span>
        )}
      </div>
      {rightSlot && <div className="flex items-center gap-1.5 shrink-0">{rightSlot}</div>}
    </div>
  );
};
