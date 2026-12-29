'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Check,
  Flag,
  Info,
  Mail,
  MailOpen,
  MessageSquare,
  Pin,
  ThumbsUp,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { notificationHref } from '@/lib/notification-link';
import type { NotificationItem, NotificationType } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass } from '@/components/ui/styles';
import { cn } from '@/lib/cn';

const TYPE_ICON: Record<NotificationType, typeof Bell> = {
  new_solution: MessageSquare,
  new_comment: MessageSquare,
  solution_pinned: Pin,
  solution_vote: ThumbsUp,
  report_update: Flag,
  system: Info,
};

const TYPE_STYLE: Record<NotificationType, string> = {
  new_solution: 'bg-cobalt-soft text-cobalt',
  new_comment: 'bg-sage-soft text-sage',
  solution_pinned: 'bg-amber-soft text-[#9a5313]',
  solution_vote: 'bg-coral-soft text-coral',
  report_update: 'bg-plum-soft text-plum',
  system: 'bg-paper-deep text-ink-soft',
};

const TYPE_LABEL: Record<NotificationType, string> = {
  new_solution: 'Lời giải mới',
  new_comment: 'Bình luận mới',
  solution_pinned: 'Đáp án chuẩn',
  solution_vote: 'Bình chọn',
  report_update: 'Xử lý báo cáo',
  system: 'Hệ thống',
};

export function NotificationsList({
  initialNotifications,
  initialUnread,
}: {
  initialNotifications: NotificationItem[];
  initialUnread: number;
}) {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>(initialNotifications);
  const [unread, setUnread] = useState(initialUnread);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(
    () => (tab === 'unread' ? items.filter((item) => !item.readAt) : items),
    [items, tab],
  );

  async function markAll() {
    if (unread === 0 || markingAll) return;
    setMarkingAll(true);
    setError(null);
    try {
      const data = await apiFetch<{ ok: boolean; unreadCount: number }>('/api/notifications', {
        method: 'PATCH',
        body: { all: true },
      });
      const now = new Date().toISOString();
      setItems((prev) => prev.map((item) => (item.readAt ? item : { ...item, readAt: now })));
      setUnread(data.unreadCount);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  }

  async function markOne(item: NotificationItem) {
    if (item.readAt || busyId) return;
    setBusyId(item.id);
    setError(null);
    const optimisticAt = new Date().toISOString();
    const previous = items;
    setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, readAt: optimisticAt } : n)));
    try {
      const data = await apiFetch<{ ok: boolean; unreadCount: number }>('/api/notifications', {
        method: 'PATCH',
        body: { ids: [item.id] },
      });
      setUnread(data.unreadCount);
    } catch (err) {
      setItems(previous);
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Lọc thông báo">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            onClick={() => setTab('all')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors',
              tab === 'all' ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            <Mail className="h-4 w-4" /> Tất cả
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', tab === 'all' ? 'bg-white/20' : 'bg-ink/5')}>
              {items.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'unread'}
            onClick={() => setTab('unread')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors',
              tab === 'unread' ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            <MailOpen className="h-4 w-4" /> Chưa đọc
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', tab === 'unread' ? 'bg-white/20' : 'bg-coral/15 text-coral')}>
              {unread}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void markAll()}
          disabled={unread === 0 || markingAll}
          className={buttonClass('secondary', 'sm')}
        >
          {markingAll ? <Spinner label="Đang xử lý…" /> : (
            <>
              <CheckCheck className="h-4 w-4" /> Đánh dấu tất cả đã đọc
            </>
          )}
        </button>
      </div>

      {error ? <Alert tone="error" className="mt-4">{error}</Alert> : null}

      {visible.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={Bell}
          tone={tab === 'unread' ? 'cobalt' : 'neutral'}
          title={tab === 'unread' ? 'Bạn đã đọc hết thông báo' : 'Chưa có thông báo nào'}
          description={
            tab === 'unread'
              ? 'Hiện không còn thông báo chưa đọc. Các cập nhật mới sẽ xuất hiện tại đây.'
              : 'Khi có lời giải mới cho bài bạn lưu, bình luận mới, đáp án được ghim hoặc báo cáo được xử lý, bạn sẽ thấy thông báo tại đây.'
          }
          action={
            <Link href="/posts" className={buttonClass('primary', 'md')}>
              Khám phá thư viện
            </Link>
          }
        />
      ) : (
        <ul className="mt-5 space-y-2.5">
          {visible.map((item) => {
            const Icon = TYPE_ICON[item.type] ?? Bell;
            const isUnread = !item.readAt;
            const href = notificationHref(item);
            return (
              <li
                key={item.id}
                className={cn(
                  'group relative flex items-start gap-3.5 rounded-2xl border bg-card p-4 shadow-card transition-all',
                  isUnread ? 'border-cobalt/35 bg-cobalt-soft/25' : 'border-line',
                )}
              >
                <span className={cn('mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', TYPE_STYLE[item.type] ?? TYPE_STYLE.system)}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="rounded-full bg-paper-deep/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-ink-soft">
                      {TYPE_LABEL[item.type] ?? 'Thông báo'}
                    </span>
                    {item.actorName ? (
                      <span className="text-xs font-semibold text-ink-soft">{item.actorName}</span>
                    ) : null}
                    <span className="text-[11px] text-ink-muted" title={formatDateTime(item.createdAt)} suppressHydrationWarning>
                      {timeAgo(item.createdAt)}
                    </span>
                    {isUnread ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-cobalt">
                        <span className="h-1.5 w-1.5 rounded-full bg-coral" /> Chưa đọc
                      </span>
                    ) : null}
                  </div>

                  <p className={cn('mt-1.5 text-sm leading-relaxed', isUnread ? 'font-medium text-ink' : 'text-ink-soft')}>
                    {item.message}
                  </p>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    {item.postId ? (
                      <Link
                        href={href}
                        onClick={() => void markOne(item)}
                        className={buttonClass(isUnread ? 'soft' : 'secondary', 'xs')}
                      >
                        Xem chi tiết
                      </Link>
                    ) : null}
                    {isUnread ? (
                      <button
                        type="button"
                        onClick={() => void markOne(item)}
                        disabled={busyId === item.id}
                        className={buttonClass('ghost', 'xs')}
                      >
                        {busyId === item.id ? <Spinner className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                        Đánh dấu đã đọc
                      </button>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
