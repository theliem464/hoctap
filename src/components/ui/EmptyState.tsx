import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  tone = 'neutral',
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  tone?: 'neutral' | 'cobalt' | 'coral';
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong bg-card/70 px-6 py-12 text-center',
        className,
      )}
    >
      {Icon ? (
        <span
          className={cn(
            'mb-4 flex h-14 w-14 items-center justify-center rounded-2xl',
            tone === 'cobalt' && 'bg-cobalt-soft text-cobalt',
            tone === 'coral' && 'bg-coral-soft text-coral',
            tone === 'neutral' && 'bg-paper-deep text-ink-soft',
          )}
        >
          <Icon className="h-6 w-6" />
        </span>
      ) : null}
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      {description ? <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
