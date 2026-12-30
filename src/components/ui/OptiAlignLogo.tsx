import React from 'react';

interface OptiAlignLogoProps {
  compact?: boolean;
  subtitle?: string;
}

export const OptiAlignLogo: React.FC<OptiAlignLogoProps> = ({
  compact = false,
  subtitle = 'FSO',
}) => {
  return (
    <div className="inline-flex items-center gap-2 shrink-0 select-none">
      <svg
        width={compact ? 22 : 24}
        height={compact ? 22 : 24}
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
      <div className="flex items-baseline gap-1.5">
        <span
          className="text-[13px] font-semibold tracking-[0.12em] uppercase"
          style={{ color: 'var(--text-primary)' }}
        >
          OPTIALIGN
        </span>
        {subtitle && (
          <span
            className="hidden sm:inline font-mono-tech text-[10px] tracking-wider"
            style={{ color: 'var(--text-muted)' }}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};
