import { cn } from '@/lib/cn';

type ButtonVariant = 'primary' | 'ink' | 'coral' | 'secondary' | 'ghost' | 'danger' | 'soft';
type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'iconSm';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-cobalt text-white shadow-[0_12px_24px_-14px_rgba(36,87,214,0.95)] hover:bg-cobalt-dark active:translate-y-px',
  ink: 'bg-ink text-white hover:bg-[#20325a] active:translate-y-px',
  coral: 'bg-coral text-white hover:bg-[#d65f42] active:translate-y-px',
  secondary: 'bg-card text-ink border border-line-strong hover:border-cobalt/45 hover:text-cobalt hover:bg-cobalt-soft/60',
  ghost: 'text-ink-soft hover:text-ink hover:bg-ink/5',
  danger: 'bg-danger-soft text-danger border border-danger/20 hover:bg-danger hover:text-white',
  soft: 'bg-cobalt-soft text-cobalt hover:bg-[#dbe6fb]',
};

const SIZES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] gap-1 rounded-lg',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl',
  icon: 'h-9 w-9 p-0 rounded-xl',
  iconSm: 'h-8 w-8 p-0 rounded-lg',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(
    'inline-flex items-center justify-center font-semibold whitespace-nowrap select-none transition-all duration-150',
    'disabled:opacity-55 disabled:pointer-events-none',
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

export const inputClass =
  'w-full rounded-xl border border-line-strong bg-card px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/80 transition-colors focus:border-cobalt focus:outline-none focus:ring-4 focus:ring-cobalt/12 disabled:opacity-60';

export const textareaClass =
  'w-full rounded-xl border border-line-strong bg-card px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-ink-muted/80 transition-colors focus:border-cobalt focus:outline-none focus:ring-4 focus:ring-cobalt/12 disabled:opacity-60';

export const selectClass =
  'w-full appearance-none rounded-xl border border-line-strong bg-card px-3.5 py-2.5 pr-9 text-sm text-ink transition-colors focus:border-cobalt focus:outline-none focus:ring-4 focus:ring-cobalt/12 disabled:opacity-60 bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%2314213d%27 stroke-width=%272%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27m4 6 4 4 4-4%27/%3E%3C/svg%3E")] bg-[length:16px_16px] bg-[right_0.75rem_center] bg-no-repeat';

export const labelClass = 'mb-1.5 block text-[13px] font-semibold text-ink';

export const hintClass = 'mt-1.5 text-xs leading-relaxed text-ink-muted';

export const errorTextClass = 'mt-1.5 flex items-start gap-1.5 text-xs font-medium text-danger';

export const cardClass = 'rounded-2xl border border-line bg-card shadow-card';

export const chipClass =
  'inline-flex items-center gap-1 rounded-full border border-line bg-card px-2.5 py-1 text-xs font-medium text-ink-soft transition-colors hover:border-cobalt/40 hover:text-cobalt';
