'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BookMarked,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { ROLE_LABELS } from '@/lib/constants';
import type { SessionUser } from '@/lib/types';
import { cn } from '@/lib/cn';

export function UserMenu({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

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

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
      setOpen(false);
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const isMod = user.role === 'moderator' || user.role === 'admin';
  const linkClass = 'flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-ink-soft transition-colors hover:bg-paper hover:text-ink';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Menu tài khoản"
        className="flex items-center gap-2 rounded-xl border border-transparent py-1 pl-1 pr-2 transition-colors hover:border-line hover:bg-card"
      >
        <Avatar name={user.displayName} size="sm" />
        <span className="hidden max-w-[120px] truncate text-sm font-semibold text-ink md:block">{user.displayName}</span>
        <ChevronDown className={cn('h-4 w-4 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open ? (
        <div className="animate-pop absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-card shadow-pop">
          <div className="flex items-center gap-3 border-b border-line bg-paper/60 px-4 py-3.5">
            <Avatar name={user.displayName} size="md" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.displayName}</p>
              <p className="truncate text-xs text-ink-muted">{user.email}</p>
              <div className="mt-1 flex items-center gap-1.5">
                <Badge tone={user.role === 'admin' ? 'ink' : user.role === 'moderator' ? 'cobalt' : 'neutral'} size="xs">
                  {ROLE_LABELS[user.role]}
                </Badge>
                <span className="text-[11px] text-ink-muted">{user.reputation} uy tín</span>
              </div>
            </div>
          </div>
          <div className="p-1.5">
            <Link href="/collections" onClick={() => setOpen(false)} className={linkClass}>
              <BookMarked className="h-4 w-4 text-cobalt" /> Bộ sưu tập của tôi
            </Link>
            <Link href="/notifications" onClick={() => setOpen(false)} className={linkClass}>
              <Bell className="h-4 w-4 text-coral" /> Thông báo
            </Link>
            <Link href="/groups" onClick={() => setOpen(false)} className={linkClass}>
              <Users className="h-4 w-4 text-sage" /> Nhóm học của tôi
            </Link>
            <Link href="/submit" onClick={() => setOpen(false)} className={linkClass}>
              <PlusCircle className="h-4 w-4 text-ink-soft" /> Đăng bài mới
            </Link>
            {isMod ? (
              <Link href="/moderation" onClick={() => setOpen(false)} className={linkClass}>
                <ShieldCheck className="h-4 w-4 text-plum" /> Trang kiểm duyệt
              </Link>
            ) : null}
            {user.role === 'admin' ? (
              <Link href="/admin" onClick={() => setOpen(false)} className={linkClass}>
                <LayoutDashboard className="h-4 w-4 text-ink" /> Quản trị hệ thống
              </Link>
            ) : null}
          </div>
          {error ? <p className="px-4 pb-1 text-xs text-danger">{error}</p> : null}
          <div className="border-t border-line p-1.5">
            <button
              type="button"
              onClick={() => void logout()}
              disabled={busy}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-danger transition-colors hover:bg-danger-soft disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
