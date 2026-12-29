'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowBigUp,
  CheckCircle2,
  Eye,
  History,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { MAX_ATTACHMENTS } from '@/lib/constants';
import type {
  CommentCollections,
  CommentItem,
  ContentStatus,
  Role,
  SolutionItem,
  VersionEntry,
} from '@/lib/types';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, inputClass, textareaClass } from '@/components/ui/styles';
import { Markdown } from '@/components/Markdown';
import { PinnedBadge, RoleBadge } from '@/components/PostBadges';
import { AttachmentList } from '@/components/upload/AttachmentList';
import { AttachmentPicker } from '@/components/upload/AttachmentPicker';
import { ReportButton } from '@/components/ReportButton';
import { CommentThread, ThreadToggle, countComments, type ThreadViewer } from '@/components/comments/CommentThread';
import { cn } from '@/lib/cn';

function sortSolutions(list: SolutionItem[]): SolutionItem[] {
  return [...list].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

function isModeratorRole(role: Role): boolean {
  return role === 'moderator' || role === 'admin';
}

// ---------------------------------------------------------------------------
// Form nộp lời giải
// ---------------------------------------------------------------------------
function SolutionForm({
  postId,
  onCreated,
  onCancel,
}: {
  postId: string;
  onCreated: (solution: SolutionItem) => void;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState('');
  const [bodyMd, setBodyMd] = useState('');
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bodyMd.trim()) {
      setError('Vui lòng nhập nội dung lời giải.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ solution: SolutionItem }>(`/api/posts/${postId}/solutions`, {
        method: 'POST',
        body: { title: title.trim(), bodyMd: bodyMd.trim(), attachmentIds },
      });
      onCreated(data.solution);
      setTitle('');
      setBodyMd('');
      setAttachmentIds([]);
      setPreview(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <p className="font-display text-lg font-semibold text-ink">Nộp lời giải của bạn</p>
      <p className="mt-1 text-sm text-ink-soft">
        Trình bày từng bước rõ ràng, dùng Markdown và LaTeX (vd. <code className="rounded bg-paper px-1">$x^2$</code>,{' '}
        <code className="rounded bg-paper px-1">$$\\int_0^1 x\\,dx$$</code>). Mỗi đề có thể có nhiều lời giải — đừng ngại khác biệt!
      </p>

      {error ? <Alert tone="error" className="mt-3">{error}</Alert> : null}

      <div className="mt-4">
        <label htmlFor="solution-title" className="mb-1.5 block text-[13px] font-semibold text-ink">
          Tiêu đề ngắn <span className="font-normal text-ink-muted">(không bắt buộc)</span>
        </label>
        <input
          id="solution-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={180}
          placeholder="VD: Dùng tích phân từng phần, chọn u = ln x"
          className={inputClass}
        />
      </div>

      <div className="mt-3.5">
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="solution-body" className="block text-[13px] font-semibold text-ink">
            Nội dung lời giải
          </label>
          <div className="inline-flex rounded-lg border border-line bg-paper/60 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPreview(false)}
              className={cn('rounded-md px-2.5 py-1 transition-colors', !preview ? 'bg-card text-ink shadow-sm' : 'text-ink-muted hover:text-ink')}
            >
              Viết
            </button>
            <button
              type="button"
              onClick={() => setPreview(true)}
              className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition-colors', preview ? 'bg-card text-ink shadow-sm' : 'text-ink-muted hover:text-ink')}
            >
              <Eye className="h-3.5 w-3.5" /> Xem trước
            </button>
          </div>
        </div>
        {preview ? (
          <div className="min-h-[140px] rounded-xl border border-line bg-paper/40 px-3.5 py-3">
            {bodyMd.trim() ? <Markdown content={bodyMd} /> : <p className="text-sm text-ink-muted">Chưa có nội dung để xem trước.</p>}
          </div>
        ) : (
          <textarea
            id="solution-body"
            value={bodyMd}
            onChange={(event) => setBodyMd(event.target.value)}
            rows={8}
            maxLength={60000}
            placeholder={'Lời giải:\n\nTa có $I = \\int_0^1 x e^x\\,dx$…'}
            className={cn(textareaClass, 'font-mono text-[13px] leading-relaxed')}
          />
        )}
      </div>

      <div className="mt-3.5">
        <p className="mb-1.5 text-[13px] font-semibold text-ink">
          Ảnh / tệp minh họa <span className="font-normal text-ink-muted">(tối đa {MAX_ATTACHMENTS.solution})</span>
        </p>
        <AttachmentPicker initial={[]} max={MAX_ATTACHMENTS.solution} onChange={setAttachmentIds} onPendingChange={setUploading} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {onCancel ? (
          <button type="button" onClick={onCancel} disabled={busy} className={buttonClass('ghost', 'sm')}>
            Hủy
          </button>
        ) : null}
        <button type="submit" disabled={busy || uploading} className={buttonClass('primary', 'md')}>
          {busy ? <Spinner label="Đang gửi lời giải…" /> : (
            <>
              <Send className="h-4 w-4" /> Gửi lời giải
            </>
          )}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Chế độ sửa lời giải
// ---------------------------------------------------------------------------
function SolutionEditForm({
  solution,
  onSave,
  onCancel,
}: {
  solution: SolutionItem;
  onSave: (updated: SolutionItem) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(solution.title);
  const [bodyMd, setBodyMd] = useState(solution.bodyMd);
  const [attachmentIds, setAttachmentIds] = useState<string[]>(solution.attachments.map((a) => a.id));
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bodyMd.trim()) {
      setError('Nội dung lời giải không được để trống.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ solution: SolutionItem }>(`/api/solutions/${solution.id}`, {
        method: 'PATCH',
        body: { title: title.trim(), bodyMd: bodyMd.trim(), attachmentIds },
      });
      onSave(data.solution);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div>
        <label htmlFor={`edit-title-${solution.id}`} className="mb-1.5 block text-[13px] font-semibold text-ink">
          Tiêu đề ngắn
        </label>
        <input
          id={`edit-title-${solution.id}`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={180}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor={`edit-body-${solution.id}`} className="mb-1.5 block text-[13px] font-semibold text-ink">
          Nội dung lời giải
        </label>
        <textarea
          id={`edit-body-${solution.id}`}
          value={bodyMd}
          onChange={(event) => setBodyMd(event.target.value)}
          rows={10}
          maxLength={60000}
          className={cn(textareaClass, 'font-mono text-[13px] leading-relaxed')}
        />
      </div>
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-ink">Tệp đính kèm</p>
        <AttachmentPicker
          initial={solution.attachments}
          max={MAX_ATTACHMENTS.solution}
          onChange={setAttachmentIds}
          onPendingChange={setUploading}
        />
      </div>
      <p className="text-xs text-ink-muted">Mỗi lần lưu sẽ tạo một phiên bản mới trong lịch sử chỉnh sửa.</p>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className={buttonClass('ghost', 'sm')}>
          Hủy
        </button>
        <button type="submit" disabled={busy || uploading} className={buttonClass('primary', 'sm')}>
          {busy ? <Spinner label="Đang lưu…" /> : 'Lưu thay đổi'}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Section chính
// ---------------------------------------------------------------------------
export function SolutionSection({
  postId,
  postStatus,
  postAuthorId,
  viewer,
  initialSolutions,
  initialCommentsBySolution,
  loginHref,
}: {
  postId: string;
  postStatus: ContentStatus;
  postAuthorId: string;
  viewer: ThreadViewer | null;
  initialSolutions: SolutionItem[];
  initialCommentsBySolution: Record<string, CommentItem[]>;
  loginHref: string;
}) {
  const [solutions, setSolutions] = useState<SolutionItem[]>(() => sortSolutions(initialSolutions));
  const [showForm, setShowForm] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SolutionItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [openThreads, setOpenThreads] = useState<Record<string, boolean>>({});
  const [threadCounts, setThreadCounts] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const sol of initialSolutions) {
      map[sol.id] = countComments(initialCommentsBySolution[sol.id] ?? []);
    }
    return map;
  });
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [versionsFor, setVersionsFor] = useState<SolutionItem | null>(null);
  const [versions, setVersions] = useState<VersionEntry[] | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);

  const canPin = Boolean(viewer && (viewer.id === postAuthorId || isModeratorRole(viewer.role)));
  const canInteract = postStatus === 'published';

  function replaceSolution(updated: SolutionItem) {
    setSolutions((prev) => sortSolutions(prev.map((s) => (s.id === updated.id ? updated : s))));
  }

  async function vote(solution: SolutionItem) {
    if (!viewer || viewer.id === solution.author.id) return;
    setError(null);
    setBusyAction(`vote-${solution.id}`);
    try {
      const data = await apiFetch<{ voted: boolean; voteCount: number }>(`/api/solutions/${solution.id}/vote`, { method: 'POST' });
      replaceSolution({ ...solution, viewerHasVoted: data.voted, voteCount: data.voteCount });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function togglePin(solution: SolutionItem) {
    setError(null);
    setNotice(null);
    setBusyAction(`pin-${solution.id}`);
    try {
      const data = await apiFetch<{ pinned: boolean; pinnedAt: string | null }>(`/api/solutions/${solution.id}/pin`, {
        method: 'POST',
        body: { pinned: !solution.isPinned },
      });
      replaceSolution({
        ...solution,
        isPinned: data.pinned,
        pinnedAt: data.pinnedAt,
        pinnedByName: data.pinned ? (viewer?.displayName ?? null) : null,
      });
      setNotice(data.pinned ? 'Đã ghim lời giải làm “Đáp án chuẩn”.' : 'Đã bỏ ghim lời giải.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyAction(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/solutions/${deleteTarget.id}`, { method: 'DELETE' });
      setSolutions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
      setNotice('Đã xóa lời giải.');
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function openVersions(solution: SolutionItem) {
    setVersionsFor(solution);
    setVersions(null);
    setVersionsError(null);
    setVersionsLoading(true);
    try {
      const data = await apiFetch<{ versions: VersionEntry[] }>(`/api/solutions/${solution.id}/versions`);
      setVersions(data.versions);
    } catch (err) {
      setVersionsError(errorMessage(err));
    } finally {
      setVersionsLoading(false);
    }
  }

  return (
    <section id="loi-giai" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-ink">
            Lời giải &amp; đáp án <span className="text-cobalt">({solutions.length})</span>
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            Bình chọn lời giải hữu ích nhất. {canPin ? 'Với tư cách tác giả/moderator, bạn có thể ghim “Đáp án chuẩn”.' : 'Tác giả bài đăng hoặc moderator sẽ ghim “Đáp án chuẩn”.'}
          </p>
        </div>
        {canInteract && viewer ? (
          <button type="button" onClick={() => setShowForm((v) => !v)} className={buttonClass(showForm ? 'secondary' : 'primary', 'md')} aria-expanded={showForm}>
            <Plus className={cn('h-4 w-4 transition-transform', showForm && 'rotate-45')} />
            {showForm ? 'Đóng form' : 'Nộp lời giải'}
          </button>
        ) : null}
      </div>

      {!canInteract ? (
        <Alert tone="warning" className="mt-4">
          {postStatus === 'pending'
            ? 'Bài đăng đang chờ kiểm duyệt. Lời giải và bình luận sẽ mở ngay khi bài được duyệt.'
            : 'Bài đăng hiện không ở trạng thái công khai nên chưa thể nộp lời giải hay bình luận.'}
        </Alert>
      ) : null}

      {notice ? <Alert tone="success" className="mt-4">{notice}</Alert> : null}
      {error ? <Alert tone="error" className="mt-4">{error}</Alert> : null}

      {canInteract && !viewer ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-card/70 px-4 py-3.5">
          <p className="text-sm text-ink-soft">Bạn có cách giải hay? Đăng nhập để nộp lời giải, bình chọn và thảo luận.</p>
          <Link href={loginHref} className={buttonClass('primary', 'sm')}>
            Đăng nhập để nộp lời giải
          </Link>
        </div>
      ) : null}

      {canInteract && viewer && showForm ? (
        <div className="mt-4">
          <SolutionForm
            postId={postId}
            onCreated={(solution) => {
              setSolutions((prev) => sortSolutions([...prev, solution]));
              setThreadCounts((prev) => ({ ...prev, [solution.id]: 0 }));
              setShowForm(false);
              setNotice('Đã đăng lời giải của bạn. Cảm ơn bạn đã chia sẻ!');
            }}
            onCancel={() => setShowForm(false)}
          />
        </div>
      ) : null}

      {solutions.length === 0 ? (
        <EmptyState
          className="mt-5"
          icon={MessageSquare}
          tone="cobalt"
          title="Chưa có lời giải nào"
          description={
            canInteract
              ? 'Hãy là người đầu tiên chia sẻ cách giải của bạn cho đề này. Một lời giải tốt có thể giúp rất nhiều bạn khác.'
              : 'Khi bài đăng được duyệt, lời giải đầu tiên sẽ xuất hiện tại đây.'
          }
          action={
            canInteract && viewer ? (
              <button type="button" onClick={() => setShowForm(true)} className={buttonClass('primary', 'md')}>
                <Plus className="h-4 w-4" /> Nộp lời giải đầu tiên
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="mt-5 space-y-5">
          {solutions.map((solution) => {
            const isOwn = viewer?.id === solution.author.id;
            const canEdit = isOwn;
            const canDelete = Boolean(viewer && (isOwn || isModeratorRole(viewer.role)));
            const showThread = Boolean(openThreads[solution.id]);
            const threadCount = threadCounts[solution.id] ?? countComments(initialCommentsBySolution[solution.id] ?? []);
            const isEditing = editingId === solution.id;

            return (
              <article
                key={solution.id}
                id={`solution-${solution.id}`}
                className={cn(
                  'scroll-mt-24 overflow-hidden rounded-2xl border bg-card shadow-card transition-shadow',
                  solution.isPinned ? 'border-amber/60 ring-1 ring-amber/30' : 'border-line',
                )}
              >
                {solution.isPinned ? (
                  <div className="flex flex-wrap items-center gap-2 border-b border-amber/30 bg-amber-soft/70 px-4 py-2 sm:px-5">
                    <PinnedBadge />
                    <span className="text-xs font-medium text-[#8a4b12]">
                      {solution.pinnedByName ? `Được ghim bởi ${solution.pinnedByName}` : 'Được ghim'}
                      {solution.pinnedAt ? ` · ${formatDateTime(solution.pinnedAt)}` : ''}
                    </span>
                  </div>
                ) : null}

                <div className="flex gap-3 p-4 sm:gap-4 sm:p-5">
                  {/* Cột vote */}
                  <div className="flex w-14 shrink-0 flex-col items-center gap-1 sm:w-16">
                    {viewer ? (
                      <button
                        type="button"
                        onClick={() => void vote(solution)}
                        disabled={isOwn || busyAction === `vote-${solution.id}`}
                        aria-pressed={solution.viewerHasVoted}
                        title={isOwn ? 'Không thể tự bình chọn lời giải của mình' : solution.viewerHasVoted ? 'Bỏ bình chọn' : 'Bình chọn lời giải hữu ích'}
                        className={cn(
                          'flex w-full flex-col items-center gap-0.5 rounded-xl border px-1.5 py-2 transition-all',
                          solution.viewerHasVoted
                            ? 'border-cobalt bg-cobalt text-white shadow-[0_10px_18px_-12px_rgba(36,87,214,0.9)]'
                            : 'border-line bg-paper/50 text-ink-soft hover:border-cobalt/50 hover:text-cobalt',
                          isOwn && 'cursor-not-allowed opacity-55 hover:border-line hover:text-ink-soft',
                        )}
                      >
                        {busyAction === `vote-${solution.id}` ? (
                          <Spinner className="h-5 w-5" />
                        ) : (
                          <ArrowBigUp className={cn('h-6 w-6', solution.viewerHasVoted && 'fill-current')} />
                        )}
                        <span className="font-display text-lg font-bold leading-none">{solution.voteCount}</span>
                        <span className="text-[10px] font-semibold leading-none">{solution.viewerHasVoted ? 'Đã vote' : 'Hữu ích'}</span>
                      </button>
                    ) : (
                      <Link
                        href={loginHref}
                        title="Đăng nhập để bình chọn"
                        className="flex w-full flex-col items-center gap-0.5 rounded-xl border border-line bg-paper/50 px-1.5 py-2 text-ink-soft transition-colors hover:border-cobalt/50 hover:text-cobalt"
                      >
                        <ArrowBigUp className="h-6 w-6" />
                        <span className="font-display text-lg font-bold leading-none">{solution.voteCount}</span>
                        <span className="text-[10px] font-semibold leading-none">Hữu ích</span>
                      </Link>
                    )}
                  </div>

                  {/* Nội dung lời giải */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <Avatar name={solution.author.displayName} size="sm" />
                      <span className="text-sm font-semibold text-ink">{solution.author.displayName}</span>
                      <RoleBadge role={solution.author.role} size="xs" />
                      {solution.author.id === postAuthorId ? (
                        <Badge tone="coral" size="xs">
                          Tác giả đề
                        </Badge>
                      ) : null}
                      <span className="text-xs text-ink-muted" title={formatDateTime(solution.createdAt)} suppressHydrationWarning>
                        {timeAgo(solution.createdAt)}
                      </span>
                      {solution.version > 1 ? (
                        <Badge tone="neutral" size="xs" title="Số phiên bản chỉnh sửa">
                          v{solution.version}
                        </Badge>
                      ) : null}
                    </div>

                    {isEditing ? (
                      <SolutionEditForm
                        solution={solution}
                        onCancel={() => setEditingId(null)}
                        onSave={(updated) => {
                          replaceSolution({
                            ...solution,
                            ...updated,
                            viewerHasVoted: solution.viewerHasVoted,
                            attachments: updated.attachments,
                          });
                          setEditingId(null);
                          setNotice('Đã cập nhật lời giải và lưu phiên bản mới.');
                        }}
                      />
                    ) : (
                      <>
                        {solution.title ? (
                          <h3 className="mt-3 font-display text-xl font-semibold leading-snug text-ink">{solution.title}</h3>
                        ) : null}
                        <div className="mt-2">
                          <Markdown content={solution.bodyMd} />
                        </div>
                        {solution.attachments.length > 0 ? <AttachmentList attachments={solution.attachments} className="mt-3" title="Tệp đính kèm" /> : null}
                      </>
                    )}

                    {!isEditing ? (
                      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line/80 pt-3">
                        <ThreadToggle
                          open={showThread}
                          count={threadCount}
                          onClick={() => setOpenThreads((prev) => ({ ...prev, [solution.id]: !prev[solution.id] }))}
                        />

                        {canPin ? (
                          <button
                            type="button"
                            onClick={() => void togglePin(solution)}
                            disabled={busyAction === `pin-${solution.id}`}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                              solution.isPinned
                                ? 'bg-amber-soft text-[#9a5313] hover:bg-[#fbe6cd]'
                                : 'text-ink-soft hover:bg-amber-soft hover:text-[#9a5313]',
                            )}
                          >
                            {busyAction === `pin-${solution.id}` ? (
                              <Spinner className="h-3.5 w-3.5" />
                            ) : solution.isPinned ? (
                              <PinOff className="h-3.5 w-3.5" />
                            ) : (
                              <Pin className="h-3.5 w-3.5" />
                            )}
                            {solution.isPinned ? 'Bỏ ghim đáp án chuẩn' : 'Ghim đáp án chuẩn'}
                          </button>
                        ) : null}

                        {solution.version > 1 ? (
                          <button
                            type="button"
                            onClick={() => void openVersions(solution)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:bg-paper hover:text-ink"
                          >
                            <History className="h-3.5 w-3.5" /> Lịch sử (v{solution.version})
                          </button>
                        ) : null}

                        {canEdit && canInteract ? (
                          <button
                            type="button"
                            onClick={() => setEditingId(solution.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:bg-paper hover:text-ink"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Sửa
                          </button>
                        ) : null}

                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(solution);
                              setDeleteError(null);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-soft transition-colors hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Xóa
                          </button>
                        ) : null}

                        {viewer && !isOwn ? (
                          <ReportButton targetType="solution" targetId={solution.id} compact className="ml-auto" />
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                {showThread ? (
                  <div className="border-t border-line bg-paper/35 px-4 py-4 sm:px-5">
                    <CommentThread
                      postId={postId}
                      viewer={viewer}
                      postAuthorId={postAuthorId}
                      contextType="solution"
                      solutionId={solution.id}
                      initialComments={initialCommentsBySolution[solution.id] ?? []}
                      loginHref={loginHref}
                      placeholder="Hỏi thêm về lời giải này hoặc góp ý cải thiện…"
                      emptyText="Chưa có thảo luận nào cho lời giải này."
                      onCountChange={(count) => setThreadCounts((prev) => ({ ...prev, [solution.id]: count }))}
                    />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal xác nhận xóa lời giải */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title="Xóa lời giải?"
        description="Lời giải sẽ bị ẩn khỏi mọi người và không còn tính trong số lời giải của bài đăng."
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleteBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="button" onClick={() => void confirmDelete()} disabled={deleteBusy} className={buttonClass('danger', 'sm')}>
              {deleteBusy ? <Spinner label="Đang xóa…" /> : 'Xóa lời giải'}
            </button>
          </>
        }
      >
        {deleteError ? (
          <Alert tone="error">{deleteError}</Alert>
        ) : deleteTarget ? (
          <div className="rounded-xl border border-line bg-paper/60 px-3.5 py-3 text-sm text-ink-soft">
            <p className="font-semibold text-ink">{deleteTarget.title || 'Lời giải không tiêu đề'}</p>
            <p className="mt-1 line-clamp-3">{deleteTarget.bodyMd.replace(/[#*`$]/g, '').slice(0, 200)}</p>
          </div>
        ) : null}
      </Modal>

      {/* Modal lịch sử phiên bản */}
      <Modal
        open={versionsFor !== null}
        onClose={() => setVersionsFor(null)}
        title="Lịch sử chỉnh sửa lời giải"
        description={versionsFor ? `Phiên bản hiện tại: v${versionsFor.version}` : undefined}
        size="lg"
        footer={
          <button type="button" onClick={() => setVersionsFor(null)} className={buttonClass('secondary', 'sm')}>
            Đóng
          </button>
        }
      >
        {versionsLoading ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-ink-muted">
            <Spinner /> Đang tải lịch sử…
          </p>
        ) : versionsError ? (
          <Alert tone="error">{versionsError}</Alert>
        ) : versions && versions.length > 0 ? (
          <ol className="space-y-3">
            {[...versions].reverse().map((entry) => (
              <li key={entry.version} className="rounded-xl border border-line bg-paper/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                    Phiên bản v{entry.version}
                    {entry.isCurrent ? (
                      <Badge tone="success" size="xs">
                        <CheckCircle2 className="h-3 w-3" /> Hiện tại
                      </Badge>
                    ) : null}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {entry.editorName} · {formatDateTime(entry.createdAt)}
                  </span>
                </div>
                {entry.title ? <p className="mt-2 text-sm font-semibold text-ink">{entry.title}</p> : null}
                {typeof entry.metadata?.editNote === 'string' && entry.metadata.editNote ? (
                  <p className="mt-1 text-xs italic text-ink-muted">Ghi chú: {entry.metadata.editNote}</p>
                ) : null}
                <details className="mt-2 rounded-lg border border-line bg-card px-3 py-2" open={entry.isCurrent}>
                  <summary className="cursor-pointer text-xs font-semibold text-cobalt">Xem nội dung phiên bản</summary>
                  <div className="mt-2 border-t border-line pt-2">
                    <Markdown content={entry.bodyMd} compact />
                  </div>
                </details>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-6 text-center text-sm text-ink-muted">Chưa có lịch sử chỉnh sửa.</p>
        )}
      </Modal>
    </section>
  );
}

export type { CommentCollections };
