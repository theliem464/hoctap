'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { STUDY_STATUSES, STUDY_STATUS_HINTS, STUDY_STATUS_LABELS } from '@/lib/constants';
import type { CollectionSummary, StudyStatus } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, inputClass } from '@/components/ui/styles';
import { cn } from '@/lib/cn';

const STATUS_ICON: Record<StudyStatus, typeof Circle> = {
  todo: Circle,
  doing: Clock,
  done: CheckCircle2,
  review: RotateCcw,
};

const STATUS_ACTIVE: Record<StudyStatus, string> = {
  todo: 'bg-ink text-white border-ink',
  doing: 'bg-cobalt text-white border-cobalt',
  done: 'bg-success text-white border-success',
  review: 'bg-coral text-white border-coral',
};

export function PostInteractions({
  postId,
  viewerId,
  initialStatus,
  initialCollections,
  loginHref,
}: {
  postId: string;
  viewerId: string | null;
  initialStatus: StudyStatus | null;
  initialCollections: CollectionSummary[];
  loginHref: string;
}) {
  const [status, setStatus] = useState<StudyStatus | null>(initialStatus);
  const [statusBusy, setStatusBusy] = useState<StudyStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [collections, setCollections] = useState<CollectionSummary[]>(initialCollections);
  const [loaded, setLoaded] = useState(initialCollections.length > 0);
  const [open, setOpen] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  if (!viewerId) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Link href={loginHref} className={buttonClass('secondary', 'sm')}>
          <Bookmark className="h-4 w-4" /> Đăng nhập để lưu bài
        </Link>
        <Link href={loginHref} className={buttonClass('ghost', 'sm')}>
          <CheckCircle2 className="h-4 w-4" /> Theo dõi tiến độ học
        </Link>
      </div>
    );
  }

  const bookmarkedCount = collections.filter((c) => c.hasPost).length;

  async function loadCollections() {
    setListLoading(true);
    setListError(null);
    try {
      const data = await apiFetch<{ collections: CollectionSummary[] }>(`/api/collections?postId=${postId}`);
      setCollections(data.collections);
      setLoaded(true);
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setListLoading(false);
    }
  }

  function toggleOpen() {
    const next = !open;
    setOpen(next);
    if (next && !loaded) void loadCollections();
  }

  async function toggleCollection(collection: CollectionSummary) {
    setBusyId(collection.id);
    setListError(null);
    try {
      if (collection.hasPost) {
        await apiFetch(`/api/bookmarks?postId=${postId}&collectionId=${collection.id}`, { method: 'DELETE' });
        setCollections((prev) => prev.map((c) => (c.id === collection.id ? { ...c, hasPost: false } : c)));
      } else {
        await apiFetch('/api/bookmarks', { method: 'POST', body: { postId, collectionId: collection.id } });
        setCollections((prev) => prev.map((c) => (c.id === collection.id ? { ...c, hasPost: true } : c)));
      }
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  async function createAndBookmark(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) {
      setListError('Vui lòng nhập tên bộ sưu tập mới.');
      return;
    }
    setCreating(true);
    setListError(null);
    try {
      const created = await apiFetch<{ collection: CollectionSummary }>('/api/collections', {
        method: 'POST',
        body: { name },
      });
      await apiFetch('/api/bookmarks', { method: 'POST', body: { postId, collectionId: created.collection.id } });
      setCollections((prev) => [...prev, { ...created.collection, postCount: 1, hasPost: true }]);
      setNewName('');
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function changeStatus(next: StudyStatus) {
    if (statusBusy) return;
    setStatusBusy(next);
    setStatusError(null);
    try {
      await apiFetch(`/api/posts/${postId}/status`, { method: 'PUT', body: { status: next } });
      setStatus(next);
    } catch (err) {
      setStatusError(errorMessage(err));
    } finally {
      setStatusBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div ref={rootRef} className="relative">
          <button
            type="button"
            onClick={toggleOpen}
            aria-expanded={open}
            aria-haspopup="dialog"
            className={cn(
              buttonClass(bookmarkedCount > 0 ? 'coral' : 'secondary', 'sm'),
              'gap-1.5',
            )}
          >
            {bookmarkedCount > 0 ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
            {bookmarkedCount > 0 ? `Đã lưu (${bookmarkedCount})` : 'Lưu vào bộ sưu tập'}
          </button>

          {open ? (
            <div className="animate-pop absolute left-0 top-full z-40 mt-2 w-[min(92vw,340px)] rounded-2xl border border-line bg-card p-3 shadow-pop">
              <div className="flex items-center justify-between px-1 pb-2">
                <p className="text-sm font-semibold text-ink">Lưu vào bộ sưu tập</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Đóng"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:bg-ink/5 hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {listError ? <Alert tone="error" className="mb-2 text-xs">{listError}</Alert> : null}

              {listLoading ? (
                <p className="flex items-center justify-center gap-2 py-5 text-sm text-ink-muted">
                  <Spinner /> Đang tải bộ sưu tập…
                </p>
              ) : collections.length === 0 ? (
                <p className="px-1 py-2 text-sm text-ink-muted">Bạn chưa có bộ sưu tập nào. Hãy tạo bộ sưu tập đầu tiên bên dưới.</p>
              ) : (
                <ul className="max-h-56 space-y-1 overflow-y-auto">
                  {collections.map((collection) => (
                    <li key={collection.id}>
                      <button
                        type="button"
                        onClick={() => void toggleCollection(collection)}
                        disabled={busyId === collection.id}
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors',
                          collection.hasPost ? 'bg-coral-soft/70 text-ink' : 'text-ink-soft hover:bg-paper',
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border',
                            collection.hasPost ? 'border-coral bg-coral text-white' : 'border-line-strong bg-card',
                          )}
                        >
                          {collection.hasPost ? <Check className="h-3.5 w-3.5" /> : null}
                        </span>
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: collection.color }} />
                        <span className="min-w-0 flex-1 truncate font-medium">{collection.name}</span>
                        {collection.isDefault ? <span className="shrink-0 text-[10px] font-semibold text-ink-muted">mặc định</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={createAndBookmark} className="mt-3 flex items-center gap-1.5 border-t border-line pt-3">
                <input
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  maxLength={80}
                  placeholder="Tạo bộ sưu tập mới…"
                  aria-label="Tên bộ sưu tập mới"
                  className={cn(inputClass, 'h-9 py-1.5 text-xs')}
                />
                <button type="submit" disabled={creating} className={buttonClass('soft', 'sm', 'shrink-0')}>
                  {creating ? <Spinner /> : <Plus className="h-3.5 w-3.5" />}
                  Tạo
                </button>
              </form>
            </div>
          ) : null}
        </div>

        <Link href="/collections" className={buttonClass('ghost', 'sm', 'hidden sm:inline-flex')}>
          Bộ sưu tập của tôi
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-ink-soft">Tiến độ của tôi:</span>
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-card p-1" role="group" aria-label="Trạng thái học cá nhân">
          {STUDY_STATUSES.map((value) => {
            const Icon = STATUS_ICON[value];
            const active = status === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => void changeStatus(value)}
                disabled={statusBusy !== null}
                aria-pressed={active}
                title={STUDY_STATUS_HINTS[value]}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  active ? STATUS_ACTIVE[value] : 'text-ink-soft hover:bg-paper hover:text-ink',
                )}
              >
                {statusBusy === value ? <Spinner className="h-3.5 w-3.5" /> : <Icon className={cn('h-3.5 w-3.5', active && 'fill-current')} />}
                {STUDY_STATUS_LABELS[value]}
              </button>
            );
          })}
        </div>
      </div>
      {statusError ? <Alert tone="error" className="text-xs">{statusError}</Alert> : null}
    </div>
  );
}
