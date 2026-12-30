import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
  active?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'default',
  size = 'sm',
  active = false,
  className = '',
  disabled,
  children,
  style,
  ...rest
}) => {
  const sizeClasses =
    size === 'xs'
      ? 'h-6 px-2 text-[11px] gap-1'
      : size === 'md'
        ? 'h-8 px-3 text-[13px] gap-2'
        : 'h-7 px-2.5 text-[12px] gap-1.5';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? {
          backgroundColor: active ? 'var(--accent-cyan)' : 'var(--accent-cyan-dim)',
          color: active ? '#0D1115' : 'var(--accent-cyan)',
          border: '1px solid var(--accent-cyan-border)',
        }
      : variant === 'danger'
        ? {
            backgroundColor: 'var(--status-error-dim)',
            color: 'var(--status-error)',
            border: '1px solid var(--status-error-border)',
          }
        : variant === 'ghost'
          ? {
              backgroundColor: active ? 'var(--surface-active)' : 'transparent',
              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              border: active ? '1px solid var(--border-subtle)' : '1px solid transparent',
            }
          : {
              backgroundColor: active ? 'var(--surface-active)' : 'var(--surface-secondary)',
              color: active ? 'var(--text-primary)' : 'var(--text-primary)',
              border: active ? '1px solid var(--accent-cyan-border)' : '1px solid var(--border-subtle)',
            };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`inline-flex items-center justify-center font-medium transition-colors duration-150 select-none whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:brightness-110 active:translate-y-[0.5px] ${sizeClasses} ${className}`}
      style={{
        borderRadius: '4px',
        ...variantStyle,
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
};
