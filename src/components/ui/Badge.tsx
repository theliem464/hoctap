import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone =
  | 'neutral'
  | 'cobalt'
  | 'coral'
  | 'amber'
  | 'sage'
  | 'plum'
  | 'success'
  | 'danger'
  | 'ink'
  | 'outline';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-paper-deep text-ink-soft border-line',
  cobalt: 'bg-cobalt-soft text-cobalt border-cobalt/15',
  coral: 'bg-coral-soft text-[#b8462b] border-coral/20',
  amber: 'bg-amber-soft text-[#9a5313] border-amber/30',
  sage: 'bg-sage-soft text-sage border-sage/20',
  plum: 'bg-plum-soft text-plum border-plum/20',
  success: 'bg-success-soft text-success border-success/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
  ink: 'bg-ink text-white border-ink',
  outline: 'bg-transparent text-ink-soft border-line-strong',
};

export function Badge({
  children,
  tone = 'neutral',
  size = 'sm',
  className,
  title,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap',
        size === 'xs' && 'px-2 py-0.5 text-[10px] leading-4',
        size === 'sm' && 'px-2.5 py-0.5 text-[11px] leading-[18px]',
        size === 'md' && 'px-3 py-1 text-xs leading-5',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
