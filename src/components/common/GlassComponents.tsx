import React from 'react';

export function GlassBackdrop() {
  return <div className="liquid-glass-backdrop" aria-hidden="true" />;
}

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'floating' | 'dialog';
  radius?: 'card' | 'sheet' | 'capsule' | 'input' | 'thumbnail';
  children: React.ReactNode;
}

const RADIUS_MAP = {
  card: 'rounded-[28px]',
  sheet: 'rounded-[32px]',
  capsule: 'rounded-full',
  input: 'rounded-[20px]',
  thumbnail: 'rounded-[18px]',
};

export function GlassSurface({
  variant = 'default',
  radius = 'card',
  className = '',
  children,
  ...props
}: GlassSurfaceProps) {
  const surfaceClass =
    variant === 'floating'
      ? 'glass-surface-floating'
      : variant === 'dialog'
        ? 'glass-surface-dialog'
        : 'glass-surface';

  return (
    <div className={`${surfaceClass} ${RADIUS_MAP[radius]} ${className}`} {...props}>
      {children}
    </div>
  );
}

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export function GlassButton({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: GlassButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[40px] px-4 text-sm font-semibold'
      : size === 'lg'
        ? 'min-h-[56px] px-7 text-[16px] font-bold'
        : 'min-h-[48px] px-5 text-[15px] font-semibold';

  const variantClass =
    variant === 'primary'
      ? 'glass-accent-bg'
      : variant === 'danger'
        ? 'bg-[var(--lg-error-bg)] text-[var(--lg-error)] border border-[var(--lg-error)]/25'
        : variant === 'ghost'
          ? 'bg-transparent text-[var(--lg-ink)] hover:bg-[var(--lg-surface-subtle)]'
          : 'glass-surface text-[var(--lg-ink)]';

  return (
    <button
      type={type}
      className={`glass-pressable inline-flex items-center justify-center gap-2 rounded-full whitespace-nowrap shrink-0 cursor-pointer ${sizeClass} ${variantClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface GlassIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'md' | 'lg';
}

export function GlassIconButton({
  label,
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...props
}: GlassIconButtonProps) {
  const dim = size === 'lg' ? 'w-[54px] h-[54px]' : 'w-12 h-12';
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`glass-surface glass-pressable inline-flex items-center justify-center rounded-full text-[var(--lg-ink)] shrink-0 cursor-pointer ${dim} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface GlassChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

export function GlassChip({
  active = false,
  className = '',
  type = 'button',
  children,
  ...props
}: GlassChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={`glass-pressable inline-flex items-center justify-center min-h-[44px] px-5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
        active
          ? 'glass-accent-bg'
          : 'glass-surface text-[var(--lg-ink-muted)] hover:text-[var(--lg-ink)]'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

interface GlassTagProps {
  tone?: 'success' | 'info' | 'neutral' | 'error' | 'warning';
  children: React.ReactNode;
  className?: string;
}

export function GlassTag({ tone = 'neutral', children, className = '' }: GlassTagProps) {
  const toneStyles = {
    success: 'bg-[var(--lg-success-bg)] text-[var(--lg-success)]',
    info: 'bg-[var(--lg-info-bg)] text-[var(--lg-info)]',
    neutral: 'bg-[var(--lg-neutral-bg)] text-[var(--lg-neutral)]',
    error: 'bg-[var(--lg-error-bg)] text-[var(--lg-error)]',
    warning: 'bg-[var(--lg-warning-bg)] text-[var(--lg-warning)]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[13px] text-[12px] font-semibold whitespace-nowrap shrink-0 ${toneStyles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

interface GlassToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

export function GlassToggle({ checked, onChange, label, disabled = false }: GlassToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors glass-pressable ${
        checked ? 'glass-accent-bg' : 'glass-surface'
      }`}
    >
      <span
        className={`pointer-events-none block h-6 w-6 rounded-full shadow-md transition-transform duration-200 ${
          checked ? 'translate-x-6 bg-white' : 'translate-x-0 bg-[var(--lg-ink-muted)]'
        }`}
      />
    </button>
  );
}
