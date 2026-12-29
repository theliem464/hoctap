'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Flag, Info, MessageSquare, Pin, ThumbsUp, Loader2 } from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { timeAgo } from '@/lib/format';
import { notificationHref } from '@/lib/notification-link';
import type { NotificationItem, NotificationType } from '@/lib/types';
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

export function NotificationBell({ initialUnread }: { initialUnread: number }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [unread, setUnread] = useState(initialUnread);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setUnread(initialUnread);
  }, [initialUnread]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications');
      setItems(data.notifications);
      setUnread(data.unreadCount);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next) void load();
  }

  async function markAll() {
    try {
      const data = await apiFetch<{ unreadCount: number }>('/api/notifications', { method: 'PATCH', body: { all: true } });
      setUnread(data.unreadCount);
      setItems((prev) => prev?.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() })) ?? prev);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function markOne(item: NotificationItem) {
    if (item.readAt) return;
    setItems((prev) => prev?.map((n) => (n.id === item.id ? { ...n, readAt: new Date().toISOString() } : n)) ?? prev);
    setUnread((u) => Math.max(0, u - 1));
    try {
      const data = await apiFetch<{ unreadCount: number }>('/api/notifications', {
        method: 'PATCH',
        body: { ids: [item.id] },
      });
      setUnread(data.unreadCount);
    } catch {
      /* không chặn điều hướng nếu đánh dấu thất bại */
    }
  }

  const recent = items?.slice(0, 6) ?? [];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={`Thông báo${unread > 0 ? ` (${unread} chưa đọc)` : ''}`}
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <Bell className="h-[19px] w-[19px]" />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold leading-none text-white ring-2 ring-paper">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="animate-pop absolute right-0 top-full z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-line bg-card shadow-pop">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="font-display text-base font-semibold text-ink">Thông báo</p>
              <p className="text-xs text-ink-muted">{unread > 0 ? `${unread} thông báo chưa đọc` : 'Bạn đã xem hết thông báo'}</p>
            </div>
            <button
              type="button"
              onClick={markAll}
              disabled={unread === 0}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-cobalt transition-colors hover:bg-cobalt-soft disabled:opacity-40"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Đọc tất cả
            </button>
          </div>

          <div className="max-h-[360px] overflow-y-auto">
            {loading && !items ? (
              <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Đang tải thông báo…
              </div>
            ) : error && !items ? (
              <div className="px-4 py-8 text-center text-sm text-danger">
                {error}
                <button type="button" onClick={() => void load()} className="ml-2 font-semibold underline">
                  Thử lại
                </button>
              </div>
            ) : recent.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm text-ink-muted">Chưa có thông báo nào.</div>
            ) : (
              <ul className="divide-y divide-line/70">
                {recent.map((item) => {
                  const Icon = TYPE_ICON[item.type] ?? Bell;
                  const unreadItem = !item.readAt;
                  return (
                    <li key={item.id}>
                      <Link
                        href={notificationHref(item)}
                        onClick={() => {
                          void markOne(item);
                          setOpen(false);
                        }}
                        className={cn(
                          'flex gap-3 px-4 py-3 transition-colors hover:bg-paper/70',
                          unreadItem && 'bg-cobalt-soft/35',
                        )}
                      >
                        <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', TYPE_STYLE[item.type] ?? TYPE_STYLE.system)}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 text-[13px] leading-snug text-ink">{item.message}</span>
                          <span className="mt-1 block text-[11px] text-ink-muted" suppressHydrationWarning>
                            {timeAgo(item.createdAt)}
                          </span>
                        </span>
                        {unreadItem ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-coral" aria-label="Chưa đọc" /> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <Link
            href="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-line bg-paper/50 px-4 py-3 text-center text-sm font-semibold text-cobalt transition-colors hover:bg-cobalt-soft"
          >
            Xem tất cả thông báo
          </Link>
        </div>
      ) : null}
    </div>
  );
}
