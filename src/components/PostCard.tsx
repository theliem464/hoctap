import Link from 'next/link';
import { Eye, MessageSquare, Paperclip, Users } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import {
  DifficultyDots,
  PostPinnedBadge,
  PostTypeBadge,
  StatusBadge,
  VisibilityBadge,
} from '@/components/PostBadges';
import { SubjectIcon } from '@/components/SubjectIcon';
import { formatDate, timeAgo } from '@/lib/format';
import { SEMESTER_LABELS } from '@/lib/constants';
import type { PostSummary } from '@/lib/types';
import { cn } from '@/lib/cn';

export function PostCard({
  post,
  showStatus = false,
  className,
}: {
  post: PostSummary;
  /** Hiển thị badge trạng thái/visibility (dùng ở "Bài của tôi", kiểm duyệt...). */
  showStatus?: boolean;
  className?: string;
}) {
  const nonPublic = post.visibility !== 'public';
  const nonPublished = post.status !== 'published';
  const showVisibility = showStatus || nonPublic;
  const showStatusBadge = showStatus || nonPublished;

  return (
    <article
      className={cn(
        'group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-card p-5 pt-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-cobalt/30 hover:shadow-lift',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-1"
        style={{ background: `linear-gradient(90deg, ${post.subject.color}, ${post.subject.color}66)` }}
      />

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <PostTypeBadge type={post.type} />
        <Link
          href={`/subjects/${post.subject.slug}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-0.5 text-[11px] font-semibold leading-[18px] text-ink-soft transition-colors hover:text-cobalt"
        >
          <SubjectIcon icon={post.subject.icon} className="h-3.5 w-3.5" />
          {post.subject.name}
        </Link>
        {post.isPinned ? <PostPinnedBadge /> : null}
        {showStatusBadge ? <StatusBadge status={post.status} /> : null}
        {showVisibility ? <VisibilityBadge visibility={post.visibility} /> : null}
      </div>

      <h3 className="font-display text-[1.18rem] font-semibold leading-snug text-ink">
        <Link href={`/posts/${post.id}`} className="transition-colors after:absolute after:inset-0 group-hover:text-cobalt">
          {post.title}
        </Link>
      </h3>

      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-ink-soft">{post.excerpt}</p>

      {post.tags.length > 0 ? (
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {post.tags.slice(0, 3).map((tag) => (
            <span key={tag.id} className="rounded-md bg-paper-deep/70 px-2 py-0.5 text-[11px] font-medium text-ink-soft">
              #{tag.name}
            </span>
          ))}
          {post.tags.length > 3 ? <span className="px-1 text-[11px] text-ink-muted">+{post.tags.length - 3}</span> : null}
        </div>
      ) : null}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line/80 pt-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar name={post.author.displayName} size="xs" />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{post.author.displayName}</p>
              <p className="text-[11px] text-ink-muted" title={formatDate(post.publishedAt ?? post.createdAt)}>
                {timeAgo(post.publishedAt ?? post.createdAt)}
                {post.semester ? ` · ${SEMESTER_LABELS[post.semester]}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-medium text-ink-soft">
            <span className="inline-flex items-center gap-1" title={`${post.solutionCount} lời giải`}>
              <MessageSquare className="h-3.5 w-3.5 text-cobalt" />
              {post.solutionCount}
            </span>
            {post.attachmentCount > 0 ? (
              <span className="inline-flex items-center gap-1" title={`${post.attachmentCount} tệp đính kèm`}>
                <Paperclip className="h-3.5 w-3.5 text-ink-muted" />
                {post.attachmentCount}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1" title={`${post.viewCount} lượt xem`}>
              <Eye className="h-3.5 w-3.5 text-ink-muted" />
              {post.viewCount}
            </span>
            <DifficultyDots value={post.difficulty} />
          </div>
        </div>
        {post.group ? (
          <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-plum">
            <Users className="h-3 w-3" />
            {post.group.name}
          </p>
        ) : null}
      </div>
    </article>
  );
}

/** Thẻ bài viết gọn cho sidebar / danh sách dày đặc. */
export function PostCompactCard({ post, showStatus = false }: { post: PostSummary; showStatus?: boolean }) {
  return (
    <article className="group relative flex gap-3 rounded-xl border border-line/80 bg-card p-3 transition-colors hover:border-cobalt/30 hover:bg-cobalt-soft/20">
      <span
        aria-hidden="true"
        className="mt-0.5 h-auto w-1 shrink-0 rounded-full"
        style={{ background: post.subject.color }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <PostTypeBadge type={post.type} size="xs" />
          <span className="text-[11px] font-medium text-ink-muted">{post.subject.name}</span>
          {showStatus && post.status !== 'published' ? <StatusBadge status={post.status} /> : null}
        </div>
        <h4 className="mt-1 line-clamp-2 font-display text-[15px] font-semibold leading-snug text-ink group-hover:text-cobalt">
          <Link href={`/posts/${post.id}`} className="after:absolute after:inset-0">
            {post.title}
          </Link>
        </h4>
        <p className="mt-1 flex items-center gap-2 text-[11px] text-ink-muted">
          <span>{post.author.displayName}</span>
          <span>·</span>
          <span>{timeAgo(post.publishedAt ?? post.createdAt)}</span>
          <span className="ml-auto inline-flex items-center gap-1 font-medium text-ink-soft">
            <MessageSquare className="h-3 w-3" />
            {post.solutionCount}
          </span>
        </p>
      </div>
    </article>
  );
}

/** Badge nhỏ cho số lượng + nhãn (dùng trong hero, thống kê). */
export function StatPill({ label, value, tone = 'paper' }: { label: string; value: string; tone?: 'paper' | 'ink' | 'cobalt' }) {
  return (
    <div
      className={cn(
        'rounded-xl border px-3 py-2 text-center',
        tone === 'paper' && 'border-line bg-card',
        tone === 'ink' && 'border-white/15 bg-white/10 text-white',
        tone === 'cobalt' && 'border-cobalt/15 bg-cobalt-soft',
      )}
    >
      <p className={cn('font-display text-xl font-semibold leading-none', tone === 'ink' ? 'text-white' : 'text-ink')}>{value}</p>
      <p className={cn('mt-1 text-[11px] font-medium', tone === 'ink' ? 'text-white/70' : 'text-ink-muted')}>{label}</p>
    </div>
  );
}
