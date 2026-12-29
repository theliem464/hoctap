import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const TONES = {
  error: { box: 'border-danger/25 bg-danger-soft text-danger', Icon: AlertCircle },
  success: { box: 'border-success/25 bg-success-soft text-success', Icon: CheckCircle2 },
  warning: { box: 'border-amber/40 bg-amber-soft text-[#8a4b12]', Icon: AlertTriangle },
  info: { box: 'border-cobalt/20 bg-cobalt-soft text-cobalt', Icon: Info },
};

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: keyof typeof TONES;
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const { box, Icon } = TONES[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm leading-relaxed', box, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && 'mt-0.5 opacity-90')}>{children}</div> : null}
      </div>
    </div>
  );
}
