'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  History,
  MessageSquareReply,
  Paperclip,
  Pencil,
  Send,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { formatDateTime, timeAgo } from '@/lib/format';
import type { CommentItem, Role, VersionEntry } from '@/lib/types';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, textareaClass } from '@/components/ui/styles';
import { Markdown } from '@/components/Markdown';
import { RoleBadge } from '@/components/PostBadges';
import { AttachmentList } from '@/components/upload/AttachmentList';
import { AttachmentPicker } from '@/components/upload/AttachmentPicker';
import { ReportButton } from '@/components/ReportButton';
import { cn } from '@/lib/cn';

export interface ThreadViewer {
  id: string;
  role: Role;
  displayName: string;
}

interface CommentThreadProps {
  postId: string;
  viewer: ThreadViewer | null;
  postAuthorId: string;
  contextType: 'post' | 'question' | 'solution';
  questionLabel?: string | null;
  solutionId?: string | null;
  initialComments: CommentItem[];
  loginHref: string;
  emptyText?: string;
  hideComposer?: boolean;
  placeholder?: string;
  /** Gọi sau mỗi lần thêm/xóa để cập nhật số đếm bên ngoài. */
  onCountChange?: (count: number) => void;
}

export function countComments(items: CommentItem[]): number {
  let total = 0;
  for (const item of items) {
    if (!item.isDeleted) total += 1;
    if (item.replies.length > 0) total += countComments(item.replies);
  }
  return total;
}

function sortComments(items: CommentItem[]): CommentItem[] {
  return [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function mapTree(items: CommentItem[], id: string, fn: (c: CommentItem) => CommentItem): CommentItem[] {
  return items.map((item) => {
    if (item.id === id) return fn(item);
    if (item.replies.length > 0) return { ...item, replies: mapTree(item.replies, id, fn) };
    return item;
  });
}

function isModeratorRole(role: Role): boolean {
  return role === 'moderator' || role === 'admin';
}

// ---------------------------------------------------------------------------
// Một bình luận (và các trả lời lồng bên trong)
// ---------------------------------------------------------------------------
function CommentNode({
  comment,
  isReply,
  viewer,
  postAuthorId,
  loginHref,
  onVote,
  onReply,
  onEdit,
  onAskDelete,
  onShowVersions,
}: {
  comment: CommentItem;
  isReply: boolean;
  viewer: ThreadViewer | null;
  postAuthorId: string;
  loginHref: string;
  onVote: (comment: CommentItem) => Promise<void>;
  onReply: (rootId: string, bodyMd: string) => Promise<{ ok: boolean; error?: string }>;
  onEdit: (commentId: string, bodyMd: string) => Promise<{ ok: boolean; error?: string }>;
  onAskDelete: (comment: CommentItem) => void;
  onShowVersions: (comment: CommentItem) => void;
}) {
  const [replying, setReplying] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(comment.bodyMd);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const isOwn = viewer?.id === comment.author.id;
  const canDelete = Boolean(viewer && (isOwn || isModeratorRole(viewer.role)));
  const canVote = Boolean(viewer && !isOwn);

  async function submitReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = replyText.trim();
    if (!text) {
      setReplyError('Vui lòng nhập nội dung trả lời.');
      return;
    }
    setReplyBusy(true);
    setReplyError(null);
    const result = await onReply(comment.parentId ?? comment.id, text);
    setReplyBusy(false);
    if (result.ok) {
      setReplyText('');
      setReplying(false);
    } else {
      setReplyError(result.error ?? 'Không gửi được trả lời.');
    }
  }

  async function submitEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = editText.trim();
    if (!text) {
      setEditError('Nội dung bình luận không được để trống.');
      return;
    }
    setEditBusy(true);
    setEditError(null);
    const result = await onEdit(comment.id, text);
    setEditBusy(false);
    if (result.ok) {
      setEditing(false);
    } else {
      setEditError(result.error ?? 'Không lưu được chỉnh sửa.');
    }
  }

  if (comment.isDeleted) {
    return (
      <div className={cn('rounded-xl border border-dashed border-line bg-paper/40 px-3.5 py-2.5 text-sm italic text-ink-muted', !isReply && 'mt-3')}>
        Bình luận này đã bị xóa.
        {comment.replies.length > 0 ? (
          <div className="mt-3 space-y-3 border-l-2 border-line pl-3.5 not-italic">
            {comment.replies.map((reply) => (
              <CommentNode
                key={reply.id}
                comment={reply}
                isReply
                viewer={viewer}
                postAuthorId={postAuthorId}
                loginHref={loginHref}
                onVote={onVote}
                onReply={onReply}
                onEdit={onEdit}
                onAskDelete={onAskDelete}
                onShowVersions={onShowVersions}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={cn(!isReply && 'mt-4 first:mt-0')}>
      <div className="flex gap-3">
        <Avatar name={comment.author.displayName} size={isReply ? 'xs' : 'sm'} className={isReply ? 'mt-0.5' : ''} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-ink">{comment.author.displayName}</span>
            <RoleBadge role={comment.author.role} size="xs" />
            {comment.author.id === postAuthorId ? (
              <Badge tone="coral" size="xs">
                Tác giả bài đăng
              </Badge>
            ) : null}
            <span className="text-[11px] text-ink-muted" title={formatDateTime(comment.createdAt)} suppressHydrationWarning>
              {timeAgo(comment.createdAt)}
            </span>
            {comment.version > 1 ? (
              <span className="text-[11px] text-ink-muted">· đã chỉnh sửa</span>
            ) : null}
          </div>

          {editing ? (
            <form onSubmit={submitEdit} className="mt-2 space-y-2">
              {editError ? <Alert tone="error">{editError}</Alert> : null}
              <textarea
                value={editText}
                onChange={(event) => setEditText(event.target.value)}
                rows={3}
                maxLength={12000}
                className={textareaClass}
                aria-label="Sửa bình luận"
              />
              <div className="flex items-center gap-2">
                <button type="submit" disabled={editBusy} className={buttonClass('primary', 'xs')}>
                  {editBusy ? <Spinner /> : 'Lưu'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setEditText(comment.bodyMd);
                    setEditError(null);
                  }}
                  disabled={editBusy}
                  className={buttonClass('ghost', 'xs')}
                >
                  Hủy
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-1">
              <Markdown content={comment.bodyMd} compact />
            </div>
          )}

          {comment.attachments.length > 0 ? <AttachmentList attachments={comment.attachments} className="mt-2" /> : null}

          {!editing ? (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {viewer ? (
                <button
                  type="button"
                  onClick={() => void onVote(comment)}
                  disabled={!canVote}
                  title={isOwn ? 'Không thể tự bình chọn bình luận của mình' : 'Hữu ích'}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors',
                    comment.viewerHasVoted ? 'bg-cobalt-soft text-cobalt' : 'text-ink-muted hover:bg-ink/5 hover:text-ink',
                    !canVote && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <ThumbsUp className={cn('h-3.5 w-3.5', comment.viewerHasVoted && 'fill-current')} />
                  {comment.voteCount > 0 ? comment.voteCount : ''}
                  <span className={comment.voteCount > 0 ? 'sr-only' : ''}>Hữu ích</span>
                </button>
              ) : (
                <Link href={loginHref} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted hover:text-cobalt">
                  <ThumbsUp className="h-3.5 w-3.5" /> {comment.voteCount > 0 ? comment.voteCount : 'Hữu ích'}
                </Link>
              )}

              {viewer ? (
                <button
                  type="button"
                  onClick={() => setReplying((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  <MessageSquareReply className="h-3.5 w-3.5" /> Trả lời
                </button>
              ) : null}

              {isOwn ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true);
                    setEditText(comment.bodyMd);
                    setEditError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  <Pencil className="h-3.5 w-3.5" /> Sửa
                </button>
              ) : null}

              {comment.version > 1 ? (
                <button
                  type="button"
                  onClick={() => onShowVersions(comment)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  <History className="h-3.5 w-3.5" /> Lịch sử
                </button>
              ) : null}

              {canDelete ? (
                <button
                  type="button"
                  onClick={() => onAskDelete(comment)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Xóa
                </button>
              ) : null}

              {viewer && !isOwn ? <ReportButton targetType="comment" targetId={comment.id} compact /> : null}
            </div>
          ) : null}

          {replying ? (
            <form onSubmit={submitReply} className="mt-2 rounded-xl border border-line bg-paper/50 p-2.5">
              {replyError ? <Alert tone="error" className="mb-2">{replyError}</Alert> : null}
              <textarea
                value={replyText}
                onChange={(event) => setReplyText(event.target.value)}
                rows={2}
                maxLength={12000}
                placeholder={`Trả lời ${comment.author.displayName}…`}
                className={textareaClass}
                aria-label="Nội dung trả lời"
                autoFocus
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplying(false);
                    setReplyError(null);
                  }}
                  className={buttonClass('ghost', 'xs')}
                >
                  Hủy
                </button>
                <button type="submit" disabled={replyBusy} className={buttonClass('primary', 'xs')}>
                  {replyBusy ? <Spinner /> : (
                    <>
                      <Send className="h-3.5 w-3.5" /> Gửi trả lời
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      </div>

      {comment.replies.length > 0 ? (
        <div className="ml-4 mt-3 space-y-3 border-l-2 border-line pl-3.5 sm:ml-5 sm:pl-4">
          {sortComments(comment.replies).map((reply) => (
            <CommentNode
              key={reply.id}
              comment={reply}
              isReply
              viewer={viewer}
              postAuthorId={postAuthorId}
              loginHref={loginHref}
              onVote={onVote}
              onReply={onReply}
              onEdit={onEdit}
              onAskDelete={onAskDelete}
              onShowVersions={onShowVersions}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Luồng bình luận: composer + danh sách + modal xóa/lịch sử
// ---------------------------------------------------------------------------
export function CommentThread({
  postId,
  viewer,
  postAuthorId,
  contextType,
  questionLabel = null,
  solutionId = null,
  initialComments,
  loginHref,
  emptyText = 'Chưa có bình luận nào. Hãy là người mở đầu cuộc thảo luận!',
  hideComposer = false,
  placeholder = 'Viết bình luận của bạn… Hỗ trợ Markdown và LaTeX ($x^2$, $$\\int_0^1 x\\,dx$$).',
  onCountChange,
}: CommentThreadProps) {
  const [comments, setComments] = useState<CommentItem[]>(() => sortComments(initialComments));
  const [body, setBody] = useState('');
  const [attachmentIds, setAttachmentIds] = useState<string[]>([]);
  const [showAttach, setShowAttach] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CommentItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [versionsFor, setVersionsFor] = useState<CommentItem | null>(null);
  const [versions, setVersions] = useState<VersionEntry[] | null>(null);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);

  function update(next: CommentItem[]) {
    setComments(next);
    onCountChange?.(countComments(next));
  }

  async function submitNew(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = body.trim();
    if (!text) {
      setError('Vui lòng nhập nội dung bình luận.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await apiFetch<{ comment: CommentItem }>(`/api/posts/${postId}/comments`, {
        method: 'POST',
        body: {
          bodyMd: text,
          solutionId,
          contextType,
          questionLabel: contextType === 'question' ? questionLabel : null,
          parentId: null,
          attachmentIds,
        },
      });
      update(sortComments([...comments, data.comment]));
      setBody('');
      setAttachmentIds([]);
      setShowAttach(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleVote(comment: CommentItem) {
    try {
      const data = await apiFetch<{ voted: boolean; voteCount: number }>(`/api/comments/${comment.id}/vote`, { method: 'POST' });
      update(mapTree(comments, comment.id, (c) => ({ ...c, viewerHasVoted: data.voted, voteCount: data.voteCount })));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleReply(rootId: string, bodyMd: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const data = await apiFetch<{ comment: CommentItem }>(`/api/posts/${postId}/comments`, {
        method: 'POST',
        body: {
          bodyMd,
          solutionId,
          contextType,
          questionLabel: contextType === 'question' ? questionLabel : null,
          parentId: rootId,
          attachmentIds: [],
        },
      });
      update(
        mapTree(comments, rootId, (c) => ({ ...c, replies: sortComments([...c.replies, data.comment]) })),
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  async function handleEdit(commentId: string, bodyMd: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const data = await apiFetch<{ comment: CommentItem }>(`/api/comments/${commentId}`, {
        method: 'PATCH',
        body: { bodyMd },
      });
      update(
        mapTree(comments, commentId, (c) => ({
          ...c,
          bodyMd: data.comment.bodyMd,
          updatedAt: data.comment.updatedAt,
          version: data.comment.version,
          attachments: data.comment.attachments,
        })),
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/comments/${deleteTarget.id}`, { method: 'DELETE' });
      update(mapTree(comments, deleteTarget.id, (c) => ({ ...c, isDeleted: true })));
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function openVersions(comment: CommentItem) {
    setVersionsFor(comment);
    setVersions(null);
    setVersionsError(null);
    setVersionsLoading(true);
    try {
      const data = await apiFetch<{ versions: VersionEntry[] }>(`/api/comments/${comment.id}/versions`);
      setVersions(data.versions);
    } catch (err) {
      setVersionsError(errorMessage(err));
    } finally {
      setVersionsLoading(false);
    }
  }

  return (
    <div>
      {!hideComposer ? (
        viewer ? (
          <form onSubmit={submitNew} className="rounded-2xl border border-line bg-card p-3 shadow-sm sm:p-4">
            {error ? <Alert tone="error" className="mb-3">{error}</Alert> : null}
            <div className="flex gap-3">
              <Avatar name={viewer.displayName} size="sm" className="mt-1 hidden sm:inline-flex" />
              <div className="min-w-0 flex-1">
                <textarea
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  rows={3}
                  maxLength={12000}
                  placeholder={placeholder}
                  aria-label="Nội dung bình luận"
                  className={textareaClass}
                />
                {showAttach ? (
                  <div className="mt-2.5">
                    <AttachmentPicker
                      max={3}
                      onChange={setAttachmentIds}
                      onPendingChange={setUploading}
                    />
                  </div>
                ) : null}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAttach((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-ink-soft transition-colors hover:bg-paper hover:text-cobalt"
                  >
                    <Paperclip className="h-3.5 w-3.5" /> {showAttach ? 'Ẩn đính kèm' : 'Đính kèm ảnh/tệp'}
                  </button>
                  <button type="submit" disabled={busy || uploading} className={buttonClass('primary', 'sm')}>
                    {busy ? <Spinner label="Đang gửi…" /> : (
                      <>
                        <Send className="h-3.5 w-3.5" /> Gửi bình luận
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong bg-card/70 px-4 py-3.5">
            <p className="text-sm text-ink-soft">Đăng nhập để tham gia thảo luận và bình chọn bình luận hữu ích.</p>
            <Link href={loginHref} className={buttonClass('soft', 'sm')}>
              Đăng nhập
            </Link>
          </div>
        )
      ) : null}

      {comments.length === 0 ? (
        <p className="mt-4 rounded-xl bg-paper/50 px-4 py-4 text-center text-sm text-ink-muted">{emptyText}</p>
      ) : (
        <div className={cn(!hideComposer && 'mt-5')}>
          {comments.map((comment) => (
            <CommentNode
              key={comment.id}
              comment={comment}
              isReply={false}
              viewer={viewer}
              postAuthorId={postAuthorId}
              loginHref={loginHref}
              onVote={handleVote}
              onReply={handleReply}
              onEdit={handleEdit}
              onAskDelete={(target) => {
                setDeleteTarget(target);
                setDeleteError(null);
              }}
              onShowVersions={(target) => void openVersions(target)}
            />
          ))}
        </div>
      )}

      <Modal
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title="Xóa bình luận?"
        description="Bình luận sẽ bị ẩn khỏi mọi người (xóa mềm) nhưng các trả lời bên dưới vẫn được giữ lại."
        size="sm"
        footer={
          <>
            {deleteError ? null : (
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleteBusy} className={buttonClass('ghost', 'sm')}>
                Hủy
              </button>
            )}
            {deleteError ? (
              <button type="button" onClick={() => setDeleteTarget(null)} className={buttonClass('secondary', 'sm')}>
                Đóng
              </button>
            ) : (
              <button type="button" onClick={() => void confirmDelete()} disabled={deleteBusy} className={buttonClass('danger', 'sm')}>
                {deleteBusy ? <Spinner label="Đang xóa…" /> : 'Xóa bình luận'}
              </button>
            )}
          </>
        }
      >
        {deleteError ? (
          <Alert tone="error">{deleteError}</Alert>
        ) : deleteTarget ? (
          <blockquote className="rounded-xl border border-line bg-paper/60 px-3.5 py-2.5 text-sm text-ink-soft">
            {deleteTarget.bodyMd.slice(0, 240)}
            {deleteTarget.bodyMd.length > 240 ? '…' : ''}
          </blockquote>
        ) : null}
      </Modal>

      <Modal
        open={versionsFor !== null}
        onClose={() => setVersionsFor(null)}
        title="Lịch sử chỉnh sửa bình luận"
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
                    {entry.isCurrent ? <Badge tone="success" size="xs">Hiện tại</Badge> : null}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {entry.editorName} · {formatDateTime(entry.createdAt)}
                  </span>
                </div>
                {typeof entry.metadata?.editNote === 'string' && entry.metadata.editNote ? (
                  <p className="mt-1 text-xs italic text-ink-muted">Ghi chú: {entry.metadata.editNote}</p>
                ) : null}
                <div className="mt-2 rounded-lg bg-card px-3 py-2">
                  <Markdown content={entry.bodyMd} compact />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-6 text-center text-sm text-ink-muted">Chưa có lịch sử chỉnh sửa.</p>
        )}
      </Modal>
    </div>
  );
}

/** Nút thu gọn/mở luồng bình luận (dùng trong thẻ lời giải). */
export function ThreadToggle({
  open,
  count,
  onClick,
}: {
  open: boolean;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={open}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
        open ? 'bg-cobalt-soft text-cobalt' : 'text-ink-soft hover:bg-paper hover:text-cobalt',
      )}
    >
      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
      Thảo luận
      <span className="rounded-full bg-ink/5 px-1.5 py-0.5 text-[10px] font-bold text-ink-soft">{count}</span>
    </button>
  );
}

export { ChevronUp };
