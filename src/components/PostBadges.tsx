import { Clock, Globe2, Lock, Pin, Shield, ShieldCheck, Users } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import {
  CONTENT_STATUS_LABELS,
  EXAM_TYPE_LABELS,
  POST_TYPE_LABELS,
  ROLE_LABELS,
  VISIBILITY_LABELS,
} from '@/lib/constants';
import type { ContentStatus, ExamType, PostType, Role, Visibility } from '@/lib/types';
import { cn } from '@/lib/cn';

const TYPE_TONES: Record<PostType, BadgeTone> = {
  theory: 'sage',
  problem: 'cobalt',
  exam: 'coral',
};

export function PostTypeBadge({ type, size = 'sm' }: { type: PostType; size?: 'xs' | 'sm' | 'md' }) {
  return (
    <Badge tone={TYPE_TONES[type]} size={size}>
      {POST_TYPE_LABELS[type]}
    </Badge>
  );
}

export function ExamTypeBadge({ examType }: { examType: ExamType | null }) {
  if (!examType) return null;
  return <Badge tone="amber">{EXAM_TYPE_LABELS[examType]}</Badge>;
}

const STATUS_TONES: Record<ContentStatus, BadgeTone> = {
  pending: 'amber',
  published: 'success',
  hidden: 'danger',
  rejected: 'danger',
};

export function StatusBadge({ status }: { status: ContentStatus }) {
  return (
    <Badge tone={STATUS_TONES[status]} title="Trạng thái kiểm duyệt">
      {status === 'pending' ? <Clock className="h-3 w-3" /> : null}
      {CONTENT_STATUS_LABELS[status]}
    </Badge>
  );
}

export function VisibilityBadge({ visibility }: { visibility: Visibility }) {
  if (visibility === 'public') {
    return (
      <Badge tone="outline">
        <Globe2 className="h-3 w-3" />
        {VISIBILITY_LABELS.public}
      </Badge>
    );
  }
  if (visibility === 'group') {
    return (
      <Badge tone="plum">
        <Users className="h-3 w-3" />
        {VISIBILITY_LABELS.group}
      </Badge>
    );
  }
  return (
    <Badge tone="ink">
      <Lock className="h-3 w-3" />
      {VISIBILITY_LABELS.private}
    </Badge>
  );
}

export function PinnedBadge({ size = 'sm' }: { size?: 'xs' | 'sm' | 'md' }) {
  return (
    <Badge tone="amber" size={size}>
      <Pin className="h-3 w-3 fill-current" />
      Đáp án chuẩn
    </Badge>
  );
}

export function RoleBadge({ role, size = 'sm' }: { role: Role; size?: 'xs' | 'sm' }) {
  if (role === 'user') return null;
  if (role === 'moderator') {
    return (
      <Badge tone="cobalt" size={size}>
        <Shield className="h-3 w-3" />
        {ROLE_LABELS.moderator}
      </Badge>
    );
  }
  return (
    <Badge tone="ink" size={size}>
      <ShieldCheck className="h-3 w-3" />
      {ROLE_LABELS.admin}
    </Badge>
  );
}

export function PostPinnedBadge() {
  return (
    <Badge tone="amber">
      <Pin className="h-3 w-3 fill-current" />
      Được ghim
    </Badge>
  );
}

/** 5 chấm thể hiện độ khó 1..5; màu theo mức. */
export function DifficultyDots({
  value,
  showLabel = false,
  className,
}: {
  value: number;
  showLabel?: boolean;
  className?: string;
}) {
  const clamped = Math.max(1, Math.min(5, Math.round(value)));
  const fill = clamped <= 2 ? 'bg-sage' : clamped === 3 ? 'bg-amber' : 'bg-coral';
  const labels: Record<number, string> = { 1: 'Nhập môn', 2: 'Cơ bản', 3: 'Trung bình', 4: 'Khó', 5: 'Thử thách' };
  return (
    <span
      className={cn('inline-flex items-center gap-1.5', className)}
      title={`Độ khó ${clamped}/5 – ${labels[clamped]}`}
      aria-label={`Độ khó ${clamped} trên 5`}
    >
      <span className="inline-flex items-center gap-[3px]">
        {[1, 2, 3, 4, 5].map((step) => (
          <span
            key={step}
            className={cn('h-1.5 w-3.5 rounded-full', step <= clamped ? fill : 'bg-line-strong/60')}
          />
        ))}
      </span>
      {showLabel ? (
        <span className="text-xs font-medium text-ink-soft">
          {labels[clamped]} · {clamped}/5
        </span>
      ) : null}
    </span>
  );
}
