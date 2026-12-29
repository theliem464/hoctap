'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  Flag,
  History,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { formatDateTime, timeAgo } from '@/lib/format';
import { REPORT_REASON_LABELS, ROLE_LABELS } from '@/lib/constants';
import type { ModerationData, PostSummary, ReportItem, Role } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, labelClass, textareaClass } from '@/components/ui/styles';
import { DifficultyDots, PostTypeBadge, StatusBadge, VisibilityBadge } from '@/components/PostBadges';
import { SubjectIcon } from '@/components/SubjectIcon';
import { cn } from '@/lib/cn';

type Tab = 'pending' | 'reports' | 'logs';

type PostAction = 'approve' | 'reject' | 'hide' | 'restore';
type ReportAction = 'hide_target' | 'dismiss';

interface NoteAction {
  kind: 'post' | 'report';
  id: string;
  action: PostAction | ReportAction;
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'primary' | 'ink';
  placeholder: string;
  requireNote?: boolean;
}

const LOG_ACTION_META: Record<string, { label: string; tone: BadgeTone }> = {
  approve_post: { label: 'Duyệt bài', tone: 'success' },
  reject_post: { label: 'Từ chối bài', tone: 'danger' },
  hide_post: { label: 'Ẩn bài đăng', tone: 'danger' },
  restore_post: { label: 'Khôi phục bài', tone: 'cobalt' },
  hide_solution: { label: 'Ẩn lời giải', tone: 'danger' },
  hide_comment: { label: 'Ẩn bình luận', tone: 'danger' },
  dismiss_report: { label: 'Bỏ qua báo cáo', tone: 'neutral' },
  change_role: { label: 'Đổi vai trò', tone: 'plum' },
};

const TARGET_TYPE_LABEL: Record<string, string> = {
  post: 'Bài đăng',
  solution: 'Lời giải',
  comment: 'Bình luận',
  report: 'Báo cáo',
  user: 'Người dùng',
};

function targetHref(report: ReportItem): string | null {
  if (!report.targetPostId) return null;
  if (report.targetType === 'solution') return `/posts/${report.targetPostId}#solution-${report.targetId}`;
  if (report.targetType === 'comment') return `/posts/${report.targetPostId}#binh-luan`;
  return `/posts/${report.targetPostId}`;
}

function PendingPostCard({
  post,
  busy,
  onApprove,
  onAsk,
}: {
  post: PostSummary;
  busy: boolean;
  onApprove: () => void;
  onAsk: (action: 'reject' | 'hide') => void;
}) {
  return (
    <article className="relative overflow-hidden rounded-2xl border border-line bg-card p-5 pt-6 shadow-card">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: post.subject.color }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <PostTypeBadge type={post.type} size="xs" />
            <StatusBadge status={post.status} />
            {post.visibility !== 'public' ? <VisibilityBadge visibility={post.visibility} /> : null}
            <span className="inline-flex items-center gap-1 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold text-ink-soft">
              <SubjectIcon icon={post.subject.icon} className="h-3.5 w-3.5" />
              {post.subject.name}
            </span>
            <DifficultyDots value={post.difficulty} />
          </div>
          <h3 className="mt-2 font-display text-xl font-semibold leading-snug text-ink">
            <Link href={`/posts/${post.id}`} target="_blank" className="transition-colors hover:text-cobalt">
              {post.title}
            </Link>
          </h3>
          <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-ink-soft">{post.excerpt}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Avatar name={post.author.displayName} size="xs" />
              <strong className="font-semibold text-ink-soft">{post.author.displayName}</strong>
            </span>
            <span className="inline-flex items-center gap-1" title={formatDateTime(post.createdAt)} suppressHydrationWarning>
              <Clock className="h-3.5 w-3.5" /> Gửi {timeAgo(post.createdAt)}
            </span>
            {post.tags.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1">
                {post.tags.slice(0, 4).map((tag) => (
                  <span key={tag.id} className="rounded bg-paper-deep/70 px-1.5 py-0.5 text-[10px] font-medium text-ink-soft">
                    #{tag.name}
                  </span>
                ))}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/80 pt-4">
        <button type="button" onClick={onApprove} disabled={busy} className={buttonClass('primary', 'sm')}>
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-4 w-4" />}
          Duyệt &amp; đăng công khai
        </button>
        <button type="button" onClick={() => onAsk('reject')} disabled={busy} className={buttonClass('danger', 'sm')}>
          <XCircle className="h-4 w-4" /> Từ chối
        </button>
        <button type="button" onClick={() => onAsk('hide')} disabled={busy} className={buttonClass('secondary', 'sm')}>
          <EyeOff className="h-4 w-4" /> Ẩn bài
        </button>
        <Link href={`/posts/${post.id}`} target="_blank" className={buttonClass('ghost', 'sm', 'ml-auto')}>
          <ExternalLink className="h-3.5 w-3.5" /> Xem toàn bộ nội dung
        </Link>
      </div>
    </article>
  );
}

function ReportCard({
  report,
  busy,
  onAsk,
}: {
  report: ReportItem;
  busy: boolean;
  onAsk: (action: ReportAction) => void;
}) {
  const href = targetHref(report);
  const alreadyHidden = report.targetStatus === 'hidden';

  return (
    <article className="rounded-2xl border border-line bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="danger" size="sm">
            <Flag className="h-3 w-3" /> {REPORT_REASON_LABELS[report.reason] ?? report.reason}
          </Badge>
          <Badge tone="ink" size="sm">
            {TARGET_TYPE_LABEL[report.targetType] ?? report.targetType}
          </Badge>
          <StatusBadge status={report.targetStatus} />
          {alreadyHidden ? <Badge tone="neutral" size="sm">Đã ẩn trước đó</Badge> : null}
        </div>
        <span className="text-xs text-ink-muted" title={formatDateTime(report.createdAt)} suppressHydrationWarning>
          {timeAgo(report.createdAt)}
        </span>
      </div>

      <div className="mt-3 rounded-xl border border-line bg-paper/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-base font-semibold leading-snug text-ink">{report.targetTitle}</p>
          {href ? (
            <Link href={href} target="_blank" className={buttonClass('soft', 'xs', 'shrink-0')}>
              Mở nội dung <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <span className="text-xs italic text-ink-muted">Nội dung gốc không còn tồn tại</span>
          )}
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Tác giả nội dung: <strong className="font-semibold text-ink-soft">{report.targetAuthorName}</strong>
        </p>
        {report.targetExcerpt ? (
          <blockquote className="mt-2.5 border-l-2 border-line-strong pl-3 text-sm leading-relaxed text-ink-soft">
            {report.targetExcerpt}
            {report.targetExcerpt.length >= 240 ? '…' : ''}
          </blockquote>
        ) : null}
      </div>

      <div className="mt-3 text-sm text-ink-soft">
        <p>
          <span className="font-semibold text-ink">Người báo cáo:</span> {report.reporterName}
        </p>
        {report.details ? (
          <p className="mt-1 rounded-xl bg-coral-soft/50 px-3.5 py-2.5 text-sm leading-relaxed text-[#8f3a24]">
            “{report.details}”
          </p>
        ) : (
          <p className="mt-1 text-xs italic text-ink-muted">Không kèm mô tả chi tiết.</p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line/80 pt-4">
        <button
          type="button"
          onClick={() => onAsk('hide_target')}
          disabled={busy || alreadyHidden}
          className={buttonClass('danger', 'sm')}
        >
          <EyeOff className="h-4 w-4" /> Ẩn nội dung vi phạm
        </button>
        <button type="button" onClick={() => onAsk('dismiss')} disabled={busy} className={buttonClass('secondary', 'sm')}>
          <CheckCheck className="h-4 w-4" /> Bỏ qua báo cáo
        </button>
        <p className="text-xs text-ink-muted sm:ml-auto">
          {alreadyHidden
            ? 'Nội dung đã bị ẩn — xử lý báo cáo sẽ đóng tất cả báo cáo đang mở của nội dung này.'
            : 'Ẩn nội dung sẽ đóng tất cả báo cáo đang mở cùng nội dung và thông báo cho các bên.'}
        </p>
      </div>
    </article>
  );
}

export function ModerationView({
  initialData,
  viewer,
}: {
  initialData: ModerationData;
  viewer: { id: string; displayName: string; role: Role };
}) {
  const router = useRouter();
  const [data, setData] = useState<ModerationData>(initialData);
  const [tab, setTab] = useState<Tab>(
    initialData.pendingPosts.length === 0 && initialData.openReports.length > 0
      ? 'reports'
      : initialData.pendingPosts.length === 0 && initialData.logs.length > 0 && initialData.openReports.length === 0
        ? 'logs'
        : 'pending',
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [noteAction, setNoteAction] = useState<NoteAction | null>(null);
  const [note, setNote] = useState('');
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  async function reload() {
    const fresh = await apiFetch<ModerationData>('/api/moderation');
    setData(fresh);
    router.refresh();
  }

  async function runPostAction(post: PostSummary, action: PostAction, actionNote = '') {
    setBusyKey(`post-${post.id}`);
    setError(null);
    setNotice(null);
    try {
      const data = await apiFetch<{ ok: boolean; status: string }>(`/api/moderation/posts/${post.id}`, {
        method: 'POST',
        body: { action, note: actionNote },
      });
      const label =
        action === 'approve'
          ? 'Đã duyệt và đăng công khai bài viết.'
          : action === 'reject'
            ? 'Đã từ chối bài viết.'
            : action === 'hide'
              ? 'Đã ẩn bài viết.'
              : 'Đã khôi phục bài viết.';
      await reload();
      setNotice(`${label} (trạng thái mới: ${data.status})`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function runReportAction(report: ReportItem, action: ReportAction, actionNote = '') {
    setBusyKey(`report-${report.id}`);
    setError(null);
    setNotice(null);
    try {
      await apiFetch<{ ok: boolean; status: string }>(`/api/moderation/reports/${report.id}`, {
        method: 'POST',
        body: { action, note: actionNote },
      });
      await reload();
      setNotice(
        action === 'hide_target'
          ? 'Đã ẩn nội dung vi phạm và đóng các báo cáo liên quan.'
          : 'Đã bỏ qua báo cáo và thông báo cho người gửi.',
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  function askPost(post: PostSummary, action: 'reject' | 'hide') {
    setNote('');
    setNoteError(null);
    setNoteAction({
      kind: 'post',
      id: post.id,
      action,
      title: action === 'reject' ? 'Từ chối bài đăng?' : 'Ẩn bài đăng?',
      description:
        action === 'reject'
          ? `Bài “${post.title}” sẽ bị từ chối và không hiển thị công khai. Tác giả sẽ nhận được thông báo.`
          : `Bài “${post.title}” sẽ bị ẩn khỏi cộng đồng. Tác giả vẫn thấy bài kèm ghi chú của bạn.`,
      confirmLabel: action === 'reject' ? 'Từ chối bài' : 'Ẩn bài',
      tone: 'danger',
      placeholder: 'Lý do / ghi chú gửi tới tác giả (không bắt buộc)…',
      requireNote: false,
    });
  }

  function askReport(report: ReportItem, action: ReportAction) {
    setNote('');
    setNoteError(null);
    setNoteAction({
      kind: 'report',
      id: report.id,
      action,
      title: action === 'hide_target' ? 'Ẩn nội dung vi phạm?' : 'Bỏ qua báo cáo?',
      description:
        action === 'hide_target'
          ? `Nội dung “${report.targetTitle}” sẽ bị ẩn khỏi cộng đồng. Tất cả báo cáo đang mở cùng nội dung sẽ được đánh dấu đã xử lý; tác giả và người báo cáo sẽ nhận thông báo.`
          : `Báo cáo “${REPORT_REASON_LABELS[report.reason]}” sẽ bị đóng mà không ẩn nội dung. Người báo cáo sẽ nhận thông báo.`,
      confirmLabel: action === 'hide_target' ? 'Ẩn nội dung' : 'Bỏ qua báo cáo',
      tone: action === 'hide_target' ? 'danger' : 'ink',
      placeholder: 'Ghi chú xử lý (không bắt buộc)…',
      requireNote: false,
    });
  }

  async function confirmNoteAction() {
    if (!noteAction) return;
    const cleanNote = note.trim();
    if (noteAction.requireNote && !cleanNote) {
      setNoteError('Vui lòng nhập ghi chú xử lý.');
      return;
    }
    setNoteBusy(true);
    setNoteError(null);
    try {
      if (noteAction.kind === 'post') {
        const post = data.pendingPosts.find((p) => p.id === noteAction.id);
        if (!post) {
          setNoteError('Bài đăng không còn trong danh sách chờ duyệt. Hãy tải lại trang.');
          setNoteBusy(false);
          return;
        }
        await runPostAction(post, noteAction.action as PostAction, cleanNote);
      } else {
        const report = data.openReports.find((r) => r.id === noteAction.id);
        if (!report) {
          setNoteError('Báo cáo này đã được xử lý trước đó.');
          setNoteBusy(false);
          return;
        }
        await runReportAction(report, noteAction.action as ReportAction, cleanNote);
      }
      setNoteBusy(false);
      setNoteAction(null);
    } catch {
      setNoteBusy(false);
    }
  }

  const tabs: Array<{ key: Tab; label: string; count: number; icon: typeof Clock }> = [
    { key: 'pending', label: 'Chờ duyệt', count: data.counts.pendingPosts, icon: Clock },
    { key: 'reports', label: 'Báo cáo đang mở', count: data.counts.openReports, icon: Flag },
    { key: 'logs', label: 'Lịch sử kiểm duyệt', count: data.counts.logs, icon: History },
  ];

  return (
    <div className="mt-7">
      {/* Tabs */}
      <div className="grid gap-3 sm:grid-cols-3">
        {tabs.map((item) => {
          const active = tab === item.key;
          const Icon = item.icon;
          const highlight = item.key !== 'logs' && item.count > 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              aria-pressed={active}
              className={cn(
                'flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-all',
                active
                  ? 'border-ink bg-ink text-white shadow-card'
                  : 'border-line bg-card text-ink shadow-sm hover:border-cobalt/40 hover:shadow-card',
              )}
            >
              <span
                className={cn(
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                  active ? 'bg-white/10 text-white' : highlight ? 'bg-coral-soft text-coral' : 'bg-paper-deep text-ink-soft',
                )}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block font-display text-2xl font-semibold leading-none', active ? 'text-white' : 'text-ink')}>
                  {item.count}
                </span>
                <span className={cn('mt-1 block text-xs font-semibold', active ? 'text-white/75' : 'text-ink-soft')}>{item.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {notice ? <Alert tone="success" className="mt-5">{notice}</Alert> : null}
      {error ? <Alert tone="error" className="mt-5">{error}</Alert> : null}

      {/* Tab: chờ duyệt */}
      {tab === 'pending' ? (
        <div className="mt-6">
          {data.pendingPosts.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              tone="cobalt"
              title="Không còn bài đăng nào chờ duyệt"
              description="Tất cả bài mới từ tài khoản chưa đủ tin cậy đã được xử lý. Bài mới sẽ xuất hiện tại đây."
            />
          ) : (
            <div className="space-y-4">
              {data.pendingPosts.map((post) => (
                <PendingPostCard
                  key={post.id}
                  post={post}
                  busy={busyKey === `post-${post.id}`}
                  onApprove={() => void runPostAction(post, 'approve')}
                  onAsk={(action) => askPost(post, action)}
                />
              ))}
            </div>
          )}
          <p className="mt-4 text-xs leading-relaxed text-ink-muted">
            Quy tắc tự động: bài <strong>Công khai</strong> của tài khoản mới (chưa có 2 bài được đăng) sẽ vào hàng chờ duyệt. Bài{' '}
            <strong>Nhóm / Lớp</strong> do thành viên nhóm đăng được đăng ngay trong nhóm; bài <strong>Riêng tư</strong> luôn đăng
            ngay và chỉ tác giả xem được.
          </p>
        </div>
      ) : null}

      {/* Tab: báo cáo */}
      {tab === 'reports' ? (
        <div className="mt-6">
          {data.openReports.length === 0 ? (
            <EmptyState
              icon={Flag}
              title="Không có báo cáo nào đang mở"
              description="Khi thành viên báo cáo bài đăng, lời giải hoặc bình luận vi phạm, báo cáo sẽ xuất hiện tại đây để bạn xem xét."
            />
          ) : (
            <div className="space-y-4">
              {data.openReports.map((report) => (
                <ReportCard
                  key={report.id}
                  report={report}
                  busy={busyKey === `report-${report.id}`}
                  onAsk={(action) => askReport(report, action)}
                />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* Tab: lịch sử */}
      {tab === 'logs' ? (
        <div className="mt-6">
          {data.logs.length === 0 ? (
            <EmptyState
              icon={History}
              title="Chưa có hoạt động kiểm duyệt nào"
              description="Mọi thao tác duyệt, từ chối, ẩn, khôi phục, xử lý báo cáo và đổi vai trò đều được ghi lại minh bạch tại đây."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-card">
              <ul className="divide-y divide-line/80">
                {data.logs.map((log) => {
                  const meta = LOG_ACTION_META[log.action] ?? { label: log.action, tone: 'neutral' as BadgeTone };
                  return (
                    <li key={log.id} className="flex flex-wrap items-start gap-3 px-4 py-3.5 sm:px-5">
                      <Badge tone={meta.tone} size="sm" className="mt-0.5 shrink-0">
                        {meta.label}
                      </Badge>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-relaxed text-ink">{log.note || '—'}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-ink-muted">
                          <span>
                            <strong className="font-semibold text-ink-soft">{log.moderatorName}</strong>
                          </span>
                          <span>·</span>
                          <span>
                            {TARGET_TYPE_LABEL[log.targetType] ?? log.targetType}
                            {log.targetId ? ` #${log.targetId.slice(0, 8)}` : ''}
                          </span>
                          <span>·</span>
                          <span title={formatDateTime(log.createdAt)} suppressHydrationWarning>
                            {timeAgo(log.createdAt)}
                          </span>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      ) : null}

      {/* Modal ghi chú xử lý */}
      <Modal
        open={noteAction !== null}
        onClose={() => {
          if (!noteBusy) setNoteAction(null);
        }}
        title={noteAction?.title ?? ''}
        description={noteAction?.description}
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setNoteAction(null)} disabled={noteBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button
              type="button"
              onClick={() => void confirmNoteAction()}
              disabled={noteBusy}
              className={buttonClass(noteAction?.tone === 'danger' ? 'danger' : noteAction?.tone === 'primary' ? 'primary' : 'ink', 'sm')}
            >
              {noteBusy ? <Spinner label="Đang xử lý…" /> : noteAction?.confirmLabel ?? 'Xác nhận'}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {noteError ? <Alert tone="error">{noteError}</Alert> : null}
          {noteAction ? (
            <>
              <div className="flex items-start gap-2.5 rounded-xl bg-paper/70 px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                <span>
                  Thao tác được thực hiện với tư cách <strong className="text-ink">{viewer.displayName}</strong> (
                  {ROLE_LABELS[viewer.role]}) và được ghi vào lịch sử kiểm duyệt.
                </span>
              </div>
              <div>
                <label htmlFor="moderation-note" className={labelClass}>
                  Ghi chú xử lý <span className="font-normal text-ink-muted">(không bắt buộc, tối đa 500 ký tự)</span>
                </label>
                <textarea
                  id="moderation-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={4}
                  maxLength={500}
                  placeholder={noteAction.placeholder}
                  className={textareaClass}
                  autoFocus
                />
              </div>
            </>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
