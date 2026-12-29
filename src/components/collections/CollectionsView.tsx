'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BookMarked,
  BookmarkX,
  CheckCircle2,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import {
  COLLECTION_COLOR_OPTIONS,
  STUDY_STATUSES,
  STUDY_STATUS_LABELS,
} from '@/lib/constants';
import { timeAgo } from '@/lib/format';
import type { CollectionSummary, PostSummary, StudyStatus } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, hintClass, inputClass, labelClass, selectClass, textareaClass } from '@/components/ui/styles';
import { DifficultyDots, PostTypeBadge, StatusBadge } from '@/components/PostBadges';
import { SubjectIcon } from '@/components/SubjectIcon';
import { cn } from '@/lib/cn';

export interface CollectionPostItem {
  post: PostSummary;
  status: StudyStatus | null;
}

const STATUS_OPTION_STYLE: Record<StudyStatus, string> = {
  todo: 'text-ink-soft',
  doing: 'text-cobalt',
  done: 'text-success',
  review: 'text-coral',
};

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {COLLECTION_COLOR_OPTIONS.map((color) => (
        <button
          key={color}
          type="button"
          onClick={() => onChange(color)}
          aria-label={`Chọn màu ${color}`}
          aria-pressed={value === color}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform',
            value === color ? 'scale-110 border-ink' : 'border-transparent hover:scale-105',
          )}
          style={{ background: color }}
        >
          {value === color ? <CheckCircle2 className="h-4 w-4 text-white" /> : null}
        </button>
      ))}
    </div>
  );
}

export function CollectionsView({
  collections,
  selectedId,
  items: initialItems,
}: {
  collections: CollectionSummary[];
  selectedId: string | null;
  items: CollectionPostItem[];
}) {
  const router = useRouter();
  const selected = collections.find((c) => c.id === selectedId) ?? null;
  const [items, setItems] = useState<CollectionPostItem[]>(initialItems);
  const [listError, setListError] = useState<string | null>(null);
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  // Modal tạo mới
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDesc, setCreateDesc] = useState('');
  const [createColor, setCreateColor] = useState(COLLECTION_COLOR_OPTIONS[0]!);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Modal đổi tên / mô tả / màu
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editColor, setEditColor] = useState(COLLECTION_COLOR_OPTIONS[0]!);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Modal xóa
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function openCreate() {
    setCreateName('');
    setCreateDesc('');
    setCreateColor(COLLECTION_COLOR_OPTIONS[0]!);
    setCreateError(null);
    setCreateOpen(true);
  }

  async function submitCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!createName.trim()) {
      setCreateError('Vui lòng nhập tên bộ sưu tập.');
      return;
    }
    setCreateBusy(true);
    setCreateError(null);
    try {
      const data = await apiFetch<{ collection: CollectionSummary }>('/api/collections', {
        method: 'POST',
        body: { name: createName.trim(), description: createDesc.trim(), color: createColor },
      });
      setCreateOpen(false);
      router.push(`/collections?c=${data.collection.id}`);
      router.refresh();
    } catch (err) {
      setCreateError(errorMessage(err));
    } finally {
      setCreateBusy(false);
    }
  }

  function openEdit() {
    if (!selected) return;
    setEditName(selected.name);
    setEditDesc(selected.description);
    setEditColor(selected.color);
    setEditError(null);
    setEditOpen(true);
  }

  async function submitEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    if (!editName.trim()) {
      setEditError('Vui lòng nhập tên bộ sưu tập.');
      return;
    }
    setEditBusy(true);
    setEditError(null);
    try {
      await apiFetch(`/api/collections/${selected.id}`, {
        method: 'PATCH',
        body: { name: editName.trim(), description: editDesc.trim(), color: editColor },
      });
      setEditOpen(false);
      router.refresh();
    } catch (err) {
      setEditError(errorMessage(err));
    } finally {
      setEditBusy(false);
    }
  }

  async function confirmDelete() {
    if (!selected) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/collections/${selected.id}`, { method: 'DELETE' });
      setDeleteOpen(false);
      router.push('/collections');
      router.refresh();
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function removePost(item: CollectionPostItem) {
    if (!selected) return;
    setBusyPostId(item.post.id);
    setListError(null);
    try {
      await apiFetch(`/api/bookmarks?postId=${item.post.id}&collectionId=${selected.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((entry) => entry.post.id !== item.post.id));
      router.refresh();
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setBusyPostId(null);
    }
  }

  async function changeStatus(item: CollectionPostItem, status: StudyStatus) {
    setBusyPostId(item.post.id);
    setListError(null);
    try {
      await apiFetch(`/api/posts/${item.post.id}/status`, { method: 'PUT', body: { status } });
      setItems((prev) => prev.map((entry) => (entry.post.id === item.post.id ? { ...entry, status } : entry)));
    } catch (err) {
      setListError(errorMessage(err));
    } finally {
      setBusyPostId(null);
    }
  }

  const doneCount = items.filter((item) => item.status === 'done').length;
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;
  const totalSaved = collections.reduce((sum, c) => sum + c.postCount, 0);

  return (
    <>
      <div className="mt-8 grid gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* Danh sách bộ sưu tập */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-line bg-card p-4 shadow-card">
            <div className="flex items-center justify-between px-1">
              <p className="font-display text-base font-semibold text-ink">
                Bộ sưu tập <span className="text-ink-muted">({collections.length})</span>
              </p>
              <button type="button" onClick={openCreate} className={buttonClass('soft', 'xs')}>
                <Plus className="h-3.5 w-3.5" /> Tạo mới
              </button>
            </div>

            <nav className="mt-3 space-y-1.5" aria-label="Danh sách bộ sưu tập">
              {collections.map((collection) => {
                const active = collection.id === selectedId;
                return (
                  <Link
                    key={collection.id}
                    href={`/collections?c=${collection.id}`}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'block rounded-xl border px-3.5 py-3 transition-all',
                      active
                        ? 'border-cobalt/40 bg-cobalt-soft/60 shadow-sm'
                        : 'border-transparent hover:border-line hover:bg-paper/60',
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: collection.color }} />
                      <span className={cn('min-w-0 flex-1 truncate text-sm font-semibold', active ? 'text-cobalt' : 'text-ink')}>
                        {collection.name}
                      </span>
                      {collection.isDefault ? (
                        <span className="shrink-0 rounded-full bg-paper-deep px-2 py-0.5 text-[10px] font-bold text-ink-soft">Mặc định</span>
                      ) : null}
                    </div>
                    {collection.description ? (
                      <p className="mt-1 line-clamp-1 pl-5 text-xs text-ink-muted">{collection.description}</p>
                    ) : null}
                    <div className="mt-2 flex items-center gap-3 pl-5 text-[11px] font-semibold text-ink-soft">
                      <span className="inline-flex items-center gap-1">
                        <BookMarked className="h-3 w-3" /> {collection.postCount} bài
                      </span>
                      <span className="inline-flex items-center gap-1 text-success">
                        <CheckCircle2 className="h-3 w-3" /> {collection.doneCount} xong
                      </span>
                    </div>
                  </Link>
                );
              })}
            </nav>

            <p className={cn(hintClass, 'px-1')}>
              Tổng cộng bạn đã lưu {totalSaved} lượt bài vào các bộ sưu tập. Một bài có thể nằm trong nhiều bộ sưu tập.
            </p>
          </div>
        </aside>

        {/* Nội dung bộ sưu tập đang chọn */}
        <div className="min-w-0">
          {selected ? (
            <>
              <div className="relative overflow-hidden rounded-2xl border border-line bg-card p-5 pt-6 shadow-card sm:p-6 sm:pt-7">
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: selected.color }} />
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-3 w-3 rounded-full" style={{ background: selected.color }} />
                      <h2 className="font-display text-2xl font-semibold leading-tight text-ink">{selected.name}</h2>
                      {selected.isDefault ? (
                        <span className="rounded-full bg-paper-deep px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft">Mặc định</span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-ink-soft">
                      {selected.description || 'Chưa có mô tả cho bộ sưu tập này.'}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button type="button" onClick={openEdit} className={buttonClass('secondary', 'sm')}>
                      <Pencil className="h-3.5 w-3.5" /> Sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteOpen(true);
                      }}
                      disabled={selected.isDefault}
                      title={selected.isDefault ? 'Không thể xóa bộ sưu tập mặc định' : 'Xóa bộ sưu tập'}
                      className={buttonClass('danger', 'sm')}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Xóa
                    </button>
                  </div>
                </div>

                {/* Tiến độ trong bộ sưu tập */}
                <div className="mt-5 rounded-xl border border-line bg-paper/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">Tiến độ ôn tập trong bộ sưu tập</p>
                    <p className="text-xs font-semibold text-ink-soft">
                      <span className="text-success">{doneCount}</span> / {items.length} bài đã xong · {pct}%
                    </p>
                  </div>
                  <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ hoàn thành">
                    <div className="h-full rounded-full bg-gradient-to-r from-cobalt to-sage transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </div>

              {listError ? <Alert tone="error" className="mt-4">{listError}</Alert> : null}

              {items.length === 0 ? (
                <EmptyState
                  className="mt-5"
                  icon={Layers}
                  title="Bộ sưu tập này đang trống"
                  description="Hãy lưu những bài bạn muốn ôn tập vào đây. Mở một bài bất kỳ và bấm “Lưu vào bộ sưu tập”."
                  action={
                    <Link href="/posts" className={buttonClass('primary', 'md')}>
                      Khám phá thư viện
                    </Link>
                  }
                />
              ) : (
                <ul className="mt-5 space-y-3.5">
                  {items.map((item) => {
                    const busy = busyPostId === item.post.id;
                    return (
                      <li
                        key={item.post.id}
                        className="relative overflow-hidden rounded-2xl border border-line bg-card p-4 pl-5 shadow-card transition-shadow hover:shadow-lift sm:p-5 sm:pl-6"
                      >
                        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: item.post.subject.color }} />
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <PostTypeBadge type={item.post.type} size="xs" />
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft">
                                <SubjectIcon icon={item.post.subject.icon} className="h-3.5 w-3.5" />
                                {item.post.subject.name}
                              </span>
                              {item.post.status !== 'published' ? <StatusBadge status={item.post.status} /> : null}
                              <DifficultyDots value={item.post.difficulty} />
                            </div>
                            <h3 className="mt-1.5 font-display text-lg font-semibold leading-snug text-ink">
                              <Link href={`/posts/${item.post.id}`} className="transition-colors hover:text-cobalt">
                                {item.post.title}
                              </Link>
                            </h3>
                            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-ink-soft">{item.post.excerpt}</p>
                            <p className="mt-2 text-xs text-ink-muted">
                              {item.post.author.displayName} · {timeAgo(item.post.publishedAt ?? item.post.createdAt)} · {item.post.solutionCount} lời giải
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void removePost(item)}
                            disabled={busy}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                            title="Bỏ bài khỏi bộ sưu tập này"
                          >
                            <BookmarkX className="h-4 w-4" /> Bỏ lưu
                          </button>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line/80 pt-3">
                          <label htmlFor={`status-${item.post.id}`} className="text-xs font-semibold text-ink-soft">
                            Trạng thái học của tôi:
                          </label>
                          <div className="relative">
                            <select
                              id={`status-${item.post.id}`}
                              value={item.status ?? 'todo'}
                              onChange={(event) => void changeStatus(item, event.target.value as StudyStatus)}
                              disabled={busy}
                              className={cn(selectClass, 'h-9 w-44 py-1.5 pl-3 text-xs font-semibold', item.status ? STATUS_OPTION_STYLE[item.status] : 'text-ink-muted')}
                            >
                              {STUDY_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                  {STUDY_STATUS_LABELS[status]}
                                </option>
                              ))}
                            </select>
                          </div>
                          {busy ? <Spinner className="text-cobalt" /> : null}
                          {item.status === 'done' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Đã hoàn thành
                            </span>
                          ) : null}
                          <Link href={`/posts/${item.post.id}`} className={buttonClass('ghost', 'xs', 'ml-auto')}>
                            Mở bài →
                          </Link>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <EmptyState
              icon={FolderPlus}
              tone="cobalt"
              title="Chưa có bộ sưu tập nào"
              description="Tạo bộ sưu tập đầu tiên để sắp xếp các bài ôn tập theo mục tiêu của bạn."
              action={
                <button type="button" onClick={openCreate} className={buttonClass('primary', 'md')}>
                  <Plus className="h-4 w-4" /> Tạo bộ sưu tập
                </button>
              }
            />
          )}
        </div>
      </div>

      {/* Modal tạo mới */}
      <Modal
        open={createOpen}
        onClose={() => {
          if (!createBusy) setCreateOpen(false);
        }}
        title="Tạo bộ sưu tập mới"
        description="Gom các bài ôn tập theo mục tiêu: giữa kỳ, cuối kỳ, chuyên đề…"
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setCreateOpen(false)} disabled={createBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="submit" form="collection-create-form" disabled={createBusy} className={buttonClass('primary', 'sm')}>
              {createBusy ? <Spinner label="Đang tạo…" /> : 'Tạo bộ sưu tập'}
            </button>
          </>
        }
      >
        <form id="collection-create-form" onSubmit={submitCreate} className="space-y-4">
          {createError ? <Alert tone="error">{createError}</Alert> : null}
          <div>
            <label htmlFor="collection-create-name" className={labelClass}>
              Tên bộ sưu tập <span className="text-coral">*</span>
            </label>
            <input
              id="collection-create-name"
              value={createName}
              onChange={(event) => setCreateName(event.target.value)}
              maxLength={80}
              required
              placeholder="VD: Ôn thi giữa kỳ Giải tích 1"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="collection-create-desc" className={labelClass}>
              Mô tả <span className="font-normal text-ink-muted">(không bắt buộc)</span>
            </label>
            <textarea
              id="collection-create-desc"
              value={createDesc}
              onChange={(event) => setCreateDesc(event.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Mục tiêu hoặc ghi chú cho bộ sưu tập này…"
              className={textareaClass}
            />
          </div>
          <div>
            <span className={labelClass}>Màu nhận diện</span>
            <ColorPicker value={createColor} onChange={setCreateColor} />
          </div>
        </form>
      </Modal>

      {/* Modal chỉnh sửa */}
      <Modal
        open={editOpen}
        onClose={() => {
          if (!editBusy) setEditOpen(false);
        }}
        title="Chỉnh sửa bộ sưu tập"
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setEditOpen(false)} disabled={editBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="submit" form="collection-edit-form" disabled={editBusy} className={buttonClass('primary', 'sm')}>
              {editBusy ? <Spinner label="Đang lưu…" /> : 'Lưu thay đổi'}
            </button>
          </>
        }
      >
        <form id="collection-edit-form" onSubmit={submitEdit} className="space-y-4">
          {editError ? <Alert tone="error">{editError}</Alert> : null}
          <div>
            <label htmlFor="collection-edit-name" className={labelClass}>
              Tên bộ sưu tập <span className="text-coral">*</span>
            </label>
            <input
              id="collection-edit-name"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              maxLength={80}
              required
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="collection-edit-desc" className={labelClass}>
              Mô tả
            </label>
            <textarea
              id="collection-edit-desc"
              value={editDesc}
              onChange={(event) => setEditDesc(event.target.value)}
              maxLength={300}
              rows={3}
              className={textareaClass}
            />
          </div>
          <div>
            <span className={labelClass}>Màu nhận diện</span>
            <ColorPicker value={editColor} onChange={setEditColor} />
          </div>
        </form>
      </Modal>

      {/* Modal xóa */}
      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleteBusy) setDeleteOpen(false);
        }}
        title="Xóa bộ sưu tập?"
        description="Các bài đăng không bị xóa — chúng chỉ không còn nằm trong bộ sưu tập này."
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setDeleteOpen(false)} disabled={deleteBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="button" onClick={() => void confirmDelete()} disabled={deleteBusy} className={buttonClass('danger', 'sm')}>
              {deleteBusy ? <Spinner label="Đang xóa…" /> : 'Xóa bộ sưu tập'}
            </button>
          </>
        }
      >
        {deleteError ? (
          <Alert tone="error">{deleteError}</Alert>
        ) : selected ? (
          <p className="text-sm text-ink-soft">
            Bạn sắp xóa bộ sưu tập <strong className="text-ink">“{selected.name}”</strong> đang có {items.length} bài. Hành động này không thể hoàn tác.
          </p>
        ) : null}
      </Modal>
    </>
  );
}
