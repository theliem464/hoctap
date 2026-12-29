'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Flag,
  FolderPlus,
  GraduationCap,
  Layers,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import {
  ROLE_LABELS,
  ROLES,
  SUBJECT_COLOR_OPTIONS,
  SUBJECT_ICON_OPTIONS,
} from '@/lib/constants';
import { formatDate } from '@/lib/format';
import type { AdminData, AdminUser, Chapter, Role, Subject } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, hintClass, inputClass, labelClass, selectClass, textareaClass } from '@/components/ui/styles';
import { RoleBadge } from '@/components/PostBadges';
import { SubjectIcon } from '@/components/SubjectIcon';
import { cn } from '@/lib/cn';

type AdminTab = 'users' | 'subjects';

const ROLE_TONES: Record<Role, BadgeTone> = {
  user: 'neutral',
  moderator: 'cobalt',
  admin: 'ink',
};

const ROLE_HINTS: Record<Role, string> = {
  user: 'Đăng bài, nộp lời giải, bình luận. Bài công khai đầu tiên cần duyệt.',
  moderator: 'Duyệt bài, xử lý báo cáo, ẩn nội dung vi phạm, ghim đáp án chuẩn.',
  admin: 'Toàn quyền: quản lý người dùng, phân quyền, môn học và chương.',
};

interface SubjectFormState {
  mode: 'create' | 'edit';
  subjectId?: string;
  name: string;
  description: string;
  color: string;
  icon: string;
}

interface ConfirmState {
  kind: 'subject' | 'chapter';
  id: string;
  name: string;
  subjectName?: string;
  chapterCount?: number;
  postCount?: number;
}

function ColorSwatches({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (color: string) => void;
  options: string[];
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {options.map((color) => (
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

export function AdminView({ initialData, currentUserId }: { initialData: AdminData; currentUserId: string }) {
  const router = useRouter();
  const [data, setData] = useState<AdminData>(initialData);
  const [tab, setTab] = useState<AdminTab>('users');

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // ------------------------------ Người dùng ------------------------------
  const [userQuery, setUserQuery] = useState('');
  const [roleBusyId, setRoleBusyId] = useState<string | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [roleNotice, setRoleNotice] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const q = userQuery.trim().toLocaleLowerCase('vi');
    if (!q) return data.users;
    return data.users.filter(
      (u) => u.displayName.toLocaleLowerCase('vi').includes(q) || u.email.toLowerCase().includes(q),
    );
  }, [data.users, userQuery]);

  async function changeRole(user: AdminUser, role: Role) {
    if (role === user.role) return;
    setRoleBusyId(user.id);
    setRoleError(null);
    setRoleNotice(null);
    try {
      const res = await apiFetch<{ user: AdminUser }>(`/api/admin/users/${user.id}`, {
        method: 'PATCH',
        body: { role },
      });
      setData((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === res.user.id ? res.user : u)),
      }));
      setRoleNotice(`Đã cập nhật vai trò của ${res.user.displayName} thành ${ROLE_LABELS[res.user.role]}.`);
      router.refresh();
    } catch (err) {
      setRoleError(errorMessage(err));
    } finally {
      setRoleBusyId(null);
    }
  }

  // ------------------------------ Môn học / chương ------------------------------
  const [subjectForm, setSubjectForm] = useState<SubjectFormState | null>(null);
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [subjectError, setSubjectError] = useState<string | null>(null);

  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [chapterAddFor, setChapterAddFor] = useState<string | null>(null);
  const [chapterName, setChapterName] = useState('');
  const [chapterBusy, setChapterBusy] = useState(false);
  const [chapterError, setChapterError] = useState<string | null>(null);

  const [editingChapter, setEditingChapter] = useState<{ id: string; subjectId: string; name: string } | null>(null);
  const [editChapterBusy, setEditChapterBusy] = useState(false);

  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initialData.subjects.map((s) => [s.id, true])),
  );

  function openCreateSubject() {
    setSubjectError(null);
    setSubjectForm({
      mode: 'create',
      name: '',
      description: '',
      color: SUBJECT_COLOR_OPTIONS[0]!,
      icon: SUBJECT_ICON_OPTIONS[0]!.value,
    });
  }

  function openEditSubject(subject: Subject) {
    setSubjectError(null);
    setSubjectForm({
      mode: 'edit',
      subjectId: subject.id,
      name: subject.name,
      description: subject.description,
      color: subject.color,
      icon: subject.icon,
    });
  }

  async function submitSubject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subjectForm) return;
    const name = subjectForm.name.trim();
    if (name.length < 2) {
      setSubjectError('Tên môn học phải có ít nhất 2 ký tự.');
      return;
    }
    setSubjectBusy(true);
    setSubjectError(null);
    try {
      if (subjectForm.mode === 'create') {
        const res = await apiFetch<{ subject: Subject }>('/api/subjects', {
          method: 'POST',
          body: {
            name,
            description: subjectForm.description.trim(),
            color: subjectForm.color,
            icon: subjectForm.icon,
          },
        });
        setData((prev) => ({
          ...prev,
          subjects: [...prev.subjects, { ...res.subject, chapters: [] }],
        }));
        setExpanded((prev) => ({ ...prev, [res.subject.id]: true }));
        setNotice(`Đã tạo môn học “${res.subject.name}”.`);
      } else if (subjectForm.subjectId) {
        const res = await apiFetch<{ subject: Subject }>(`/api/subjects/${subjectForm.subjectId}`, {
          method: 'PATCH',
          body: {
            name,
            description: subjectForm.description.trim(),
            color: subjectForm.color,
            icon: subjectForm.icon,
          },
        });
        setData((prev) => ({
          ...prev,
          subjects: prev.subjects.map((s) =>
            s.id === res.subject.id ? { ...s, ...res.subject, chapters: s.chapters } : s,
          ),
        }));
        setNotice(`Đã cập nhật môn học “${res.subject.name}”.`);
      }
      setSubjectForm(null);
      setError(null);
      router.refresh();
    } catch (err) {
      setSubjectError(errorMessage(err));
    } finally {
      setSubjectBusy(false);
    }
  }

  async function submitAddChapter(subjectId: string) {
    const name = chapterName.trim();
    if (name.length < 2) {
      setChapterError('Tên chương phải có ít nhất 2 ký tự.');
      return;
    }
    setChapterBusy(true);
    setChapterError(null);
    try {
      const res = await apiFetch<{ chapter: Chapter }>('/api/chapters', {
        method: 'POST',
        body: { subjectId, name },
      });
      setData((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) =>
          s.id === subjectId ? { ...s, chapters: [...s.chapters, { ...res.chapter, postCount: 0 }] } : s,
        ),
      }));
      setChapterName('');
      setChapterAddFor(null);
      setNotice(`Đã thêm chương “${res.chapter.name}”.`);
      router.refresh();
    } catch (err) {
      setChapterError(errorMessage(err));
    } finally {
      setChapterBusy(false);
    }
  }

  async function saveChapterEdit() {
    if (!editingChapter) return;
    const name = editingChapter.name.trim();
    if (name.length < 2) {
      setChapterError('Tên chương phải có ít nhất 2 ký tự.');
      return;
    }
    setEditChapterBusy(true);
    setChapterError(null);
    try {
      const res = await apiFetch<{ chapter: Chapter }>(`/api/chapters/${editingChapter.id}`, {
        method: 'PATCH',
        body: { name },
      });
      setData((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) =>
          s.id === editingChapter.subjectId
            ? {
                ...s,
                chapters: s.chapters.map((c) =>
                  c.id === res.chapter.id ? { ...c, ...res.chapter, postCount: c.postCount } : c,
                ),
              }
            : s,
        ),
      }));
      setEditingChapter(null);
      setNotice(`Đã đổi tên chương thành “${res.chapter.name}”.`);
      router.refresh();
    } catch (err) {
      setChapterError(errorMessage(err));
    } finally {
      setEditChapterBusy(false);
    }
  }

  async function confirmDelete() {
    if (!confirm) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      if (confirm.kind === 'subject') {
        await apiFetch(`/api/subjects/${confirm.id}`, { method: 'DELETE' });
        setData((prev) => ({ ...prev, subjects: prev.subjects.filter((s) => s.id !== confirm.id) }));
        setNotice(`Đã xóa môn học “${confirm.name}”.`);
      } else {
        await apiFetch(`/api/chapters/${confirm.id}`, { method: 'DELETE' });
        setData((prev) => ({
          ...prev,
          subjects: prev.subjects.map((s) => ({
            ...s,
            chapters: s.chapters.filter((c) => c.id !== confirm.id),
          })),
        }));
        setNotice(`Đã xóa chương “${confirm.name}”.`);
      }
      setConfirm(null);
      router.refresh();
    } catch (err) {
      setConfirmError(errorMessage(err));
    } finally {
      setConfirmBusy(false);
    }
  }

  const stats = [
    { label: 'Người dùng', value: data.stats.users, icon: Users, tone: 'bg-cobalt-soft text-cobalt' },
    { label: 'Bài đăng (mọi trạng thái)', value: data.stats.posts, icon: FileText, tone: 'bg-sage-soft text-sage' },
    { label: 'Lời giải công khai', value: data.stats.solutions, icon: MessageSquare, tone: 'bg-plum-soft text-plum' },
    { label: 'Bài chờ duyệt', value: data.stats.pendingPosts, icon: ShieldAlert, tone: 'bg-amber-soft text-[#9a5313]', href: '/moderation' },
    { label: 'Báo cáo đang mở', value: data.stats.openReports, icon: Flag, tone: 'bg-coral-soft text-coral', href: '/moderation' },
  ];

  return (
    <div className="mt-7">
      {/* Thống kê nhanh */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((stat) => {
          const inner = (
            <>
              <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', stat.tone)}>
                <stat.icon className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-2xl font-semibold leading-none text-ink">{stat.value}</span>
                <span className="mt-1 block text-[11px] font-medium leading-tight text-ink-muted">{stat.label}</span>
              </span>
            </>
          );
          return stat.href ? (
            <Link
              key={stat.label}
              href={stat.href}
              className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3.5 py-3.5 shadow-card transition-colors hover:border-cobalt/40"
            >
              {inner}
            </Link>
          ) : (
            <div key={stat.label} className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3.5 py-3.5 shadow-card">
              {inner}
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line bg-card p-1" role="tablist" aria-label="Khu vực quản trị">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'users'}
            onClick={() => setTab('users')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              tab === 'users' ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            <Users className="h-4 w-4" /> Người dùng &amp; phân quyền
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', tab === 'users' ? 'bg-white/20' : 'bg-ink/5')}>
              {data.users.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'subjects'}
            onClick={() => setTab('subjects')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
              tab === 'subjects' ? 'bg-ink text-white shadow-sm' : 'text-ink-soft hover:text-ink',
            )}
          >
            <GraduationCap className="h-4 w-4" /> Môn học &amp; chương
            <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', tab === 'subjects' ? 'bg-white/20' : 'bg-ink/5')}>
              {data.subjects.length}
            </span>
          </button>
        </div>
        {notice ? (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-xs font-semibold text-success">
            <CheckCircle2 className="h-3.5 w-3.5" /> {notice}
          </p>
        ) : null}
      </div>

      {error ? <Alert tone="error" className="mt-5">{error}</Alert> : null}

      {/* ------------------------------ Tab người dùng ------------------------------ */}
      {tab === 'users' ? (
        <section className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={userQuery}
                onChange={(event) => setUserQuery(event.target.value)}
                placeholder="Tìm theo tên hoặc email…"
                aria-label="Tìm người dùng"
                className={cn(inputClass, 'pl-9')}
              />
            </div>
            <p className="text-xs text-ink-muted">
              Hiển thị {filteredUsers.length}/{data.users.length} tài khoản
            </p>
          </div>

          {roleError ? <Alert tone="error" className="mt-4">{roleError}</Alert> : null}
          {roleNotice ? <Alert tone="success" className="mt-4">{roleNotice}</Alert> : null}

          <div className="mt-4 overflow-hidden rounded-2xl border border-line bg-card shadow-card">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-line bg-paper/60 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3 sm:px-5">Thành viên</th>
                    <th scope="col" className="px-4 py-3">Vai trò hiện tại</th>
                    <th scope="col" className="px-4 py-3">Đóng góp</th>
                    <th scope="col" className="px-4 py-3">Tham gia</th>
                    <th scope="col" className="px-4 py-3 sm:pr-5">Phân quyền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/80">
                  {filteredUsers.map((user) => {
                    const isSelf = user.id === currentUserId;
                    const busy = roleBusyId === user.id;
                    return (
                      <tr key={user.id} className={cn(isSelf && 'bg-cobalt-soft/25')}>
                        <td className="px-4 py-3.5 sm:px-5">
                          <div className="flex items-center gap-3">
                            <Avatar name={user.displayName} size="sm" />
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                                {user.displayName}
                                {isSelf ? (
                                  <span className="rounded-full bg-cobalt-soft px-2 py-0.5 text-[10px] font-bold text-cobalt">Bạn</span>
                                ) : null}
                              </p>
                              <p className="truncate text-xs text-ink-muted">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <Badge tone={ROLE_TONES[user.role]} size="sm">
                              {ROLE_LABELS[user.role]}
                            </Badge>
                            <RoleBadge role={user.role} size="xs" />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-ink-soft">
                          <span className="font-semibold text-ink">{user.postCount}</span> bài ·{' '}
                          <span className="font-semibold text-ink">{user.solutionCount}</span> lời giải
                          <span className="mt-0.5 block text-[11px] text-ink-muted">{user.reputation} điểm uy tín</span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-ink-soft">{formatDate(user.createdAt)}</td>
                        <td className="px-4 py-3.5 sm:pr-5">
                          <div className="flex items-center gap-2">
                            {isSelf ? (
                              <span
                                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-medium text-ink-muted"
                                title="Bạn không thể tự hạ quyền của chính mình — nhờ một admin khác thực hiện."
                              >
                                <Lock className="h-3.5 w-3.5" /> Không thể tự đổi vai trò
                              </span>
                            ) : (
                              <select
                                value={user.role}
                                onChange={(event) => void changeRole(user, event.target.value as Role)}
                                disabled={busy}
                                aria-label={`Vai trò của ${user.displayName}`}
                                className={cn(selectClass, 'h-9 w-44 py-1.5 text-xs font-semibold')}
                              >
                                {ROLES.map((role) => (
                                  <option key={role} value={role}>
                                    {ROLE_LABELS[role]}
                                  </option>
                                ))}
                              </select>
                            )}
                            {busy ? <Spinner className="text-cobalt" /> : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-sm text-ink-muted">
                        Không tìm thấy người dùng nào khớp với “{userQuery}”.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
            {ROLES.map((role) => (
              <div key={role} className="rounded-xl border border-line bg-card px-3.5 py-3">
                <Badge tone={ROLE_TONES[role]} size="sm">
                  {ROLE_LABELS[role]}
                </Badge>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{ROLE_HINTS[role]}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* ------------------------------ Tab môn học ------------------------------ */}
      {tab === 'subjects' ? (
        <section className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-soft">
              Cây phân loại <strong className="text-ink">Môn học → Chương / chủ đề</strong>. Bài đăng thuộc một môn và có thể
              được gắn một chương.
            </p>
            <button type="button" onClick={openCreateSubject} className={buttonClass('primary', 'md')}>
              <Plus className="h-4 w-4" /> Thêm môn học
            </button>
          </div>

          {chapterError && !editingChapter ? (
            <Alert tone="error" className="mt-4">{chapterError}</Alert>
          ) : null}

          {data.subjects.length === 0 ? (
            <EmptyState
              className="mt-5"
              icon={FolderPlus}
              tone="cobalt"
              title="Chưa có môn học nào"
              description="Tạo môn học đầu tiên rồi thêm các chương/chủ đề bên trong để người dùng có thể đăng bài và lọc theo cây phân loại."
              action={
                <button type="button" onClick={openCreateSubject} className={buttonClass('primary', 'md')}>
                  <Plus className="h-4 w-4" /> Thêm môn học đầu tiên
                </button>
              }
            />
          ) : (
            <div className="mt-5 space-y-4">
              {data.subjects.map((subject) => {
                const open = expanded[subject.id] ?? true;
                const adding = chapterAddFor === subject.id;
                return (
                  <article key={subject.id} className="relative overflow-hidden rounded-2xl border border-line bg-card p-5 pt-6 shadow-card">
                    <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: subject.color }} />
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <span
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
                          style={{ background: `${subject.color}1f`, color: subject.color }}
                        >
                          <SubjectIcon icon={subject.icon} className="h-6 w-6" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-display text-xl font-semibold leading-tight text-ink">{subject.name}</h3>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            /{subject.slug} · {subject.chapters.length} chương · {subject.postCount ?? 0} bài công khai
                          </p>
                          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-soft">
                            {subject.description || 'Chưa có mô tả.'}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExpanded((prev) => ({ ...prev, [subject.id]: !open }))}
                          aria-expanded={open}
                          className={buttonClass('ghost', 'sm')}
                        >
                          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          {open ? 'Thu gọn' : 'Xem chương'}
                        </button>
                        <button type="button" onClick={() => openEditSubject(subject)} className={buttonClass('soft', 'sm')}>
                          <Pencil className="h-3.5 w-3.5" /> Sửa môn
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setConfirm({
                              kind: 'subject',
                              id: subject.id,
                              name: subject.name,
                              chapterCount: subject.chapters.length,
                              postCount: subject.postCount ?? 0,
                            });
                          }}
                          className={buttonClass('danger', 'sm')}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Xóa môn
                        </button>
                      </div>
                    </div>

                    {open ? (
                      <div className="mt-4 rounded-xl border border-line bg-paper/45 p-3.5 sm:p-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-ink-muted">
                            <Layers className="h-3.5 w-3.5" /> Chương / chủ đề ({subject.chapters.length})
                          </p>
                        </div>

                        {subject.chapters.length === 0 ? (
                          <p className="mt-3 rounded-lg border border-dashed border-line-strong bg-card/70 px-3.5 py-3 text-sm text-ink-muted">
                            Môn này chưa có chương nào. Thêm chương đầu tiên bên dưới.
                          </p>
                        ) : (
                          <ul className="mt-3 space-y-1.5">
                            {subject.chapters.map((chapter, index) => {
                              const isEditing = editingChapter?.id === chapter.id;
                              return (
                                <li
                                  key={chapter.id}
                                  className="flex flex-wrap items-center gap-2 rounded-xl border border-line/80 bg-card px-3 py-2"
                                >
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-paper-deep text-[10px] font-bold text-ink-soft">
                                    {String(index + 1).padStart(2, '0')}
                                  </span>
                                  {isEditing ? (
                                    <>
                                      <input
                                        value={editingChapter.name}
                                        onChange={(event) =>
                                          setEditingChapter((prev) => (prev ? { ...prev, name: event.target.value } : prev))
                                        }
                                        maxLength={140}
                                        autoFocus
                                        aria-label="Tên chương mới"
                                        className={cn(inputClass, 'h-9 min-w-[180px] flex-1 py-1.5 text-sm')}
                                        onKeyDown={(event) => {
                                          if (event.key === 'Enter') {
                                            event.preventDefault();
                                            void saveChapterEdit();
                                          } else if (event.key === 'Escape') {
                                            setEditingChapter(null);
                                            setChapterError(null);
                                          }
                                        }}
                                      />
                                      <button
                                        type="button"
                                        onClick={() => void saveChapterEdit()}
                                        disabled={editChapterBusy}
                                        className={buttonClass('primary', 'xs')}
                                      >
                                        {editChapterBusy ? <Spinner className="h-3.5 w-3.5" /> : 'Lưu'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingChapter(null);
                                          setChapterError(null);
                                        }}
                                        disabled={editChapterBusy}
                                        className={buttonClass('ghost', 'xs')}
                                      >
                                        Hủy
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">{chapter.name}</span>
                                      <span className="shrink-0 text-[11px] font-semibold text-ink-muted">
                                        {chapter.postCount ?? 0} bài
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setChapterError(null);
                                          setEditingChapter({ id: chapter.id, subjectId: subject.id, name: chapter.name });
                                        }}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-paper hover:text-cobalt"
                                        aria-label={`Sửa chương ${chapter.name}`}
                                        title="Sửa tên chương"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConfirmError(null);
                                          setConfirm({
                                            kind: 'chapter',
                                            id: chapter.id,
                                            name: chapter.name,
                                            subjectName: subject.name,
                                            postCount: chapter.postCount ?? 0,
                                          });
                                        }}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger"
                                        aria-label={`Xóa chương ${chapter.name}`}
                                        title="Xóa chương"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {editingChapter ? (
                          <p className="mt-2 text-[11px] text-ink-muted">
                            Nhấn Enter để lưu, Esc để hủy khi đang sửa tên chương.
                          </p>
                        ) : null}
                        {chapterError && editingChapter ? <Alert tone="error" className="mt-3">{chapterError}</Alert> : null}

                        <div className="mt-3">
                          {adding ? (
                            <form
                              onSubmit={(event) => {
                                event.preventDefault();
                                void submitAddChapter(subject.id);
                              }}
                              className="flex flex-col gap-2 sm:flex-row"
                            >
                              <input
                                value={chapterName}
                                onChange={(event) => setChapterName(event.target.value)}
                                maxLength={140}
                                autoFocus
                                placeholder="Tên chương mới, vd. Ứng dụng đạo hàm"
                                aria-label={`Tên chương mới cho ${subject.name}`}
                                className={cn(inputClass, 'h-10 py-2 text-sm sm:flex-1')}
                              />
                              <div className="flex items-center gap-1.5">
                                <button type="submit" disabled={chapterBusy} className={buttonClass('primary', 'sm', 'h-10')}>
                                  {chapterBusy ? <Spinner label="Đang thêm…" /> : (
                                    <>
                                      <Plus className="h-3.5 w-3.5" /> Thêm chương
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setChapterAddFor(null);
                                    setChapterName('');
                                    setChapterError(null);
                                  }}
                                  disabled={chapterBusy}
                                  className={buttonClass('ghost', 'sm', 'h-10')}
                                >
                                  Hủy
                                </button>
                              </div>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setChapterAddFor(subject.id);
                                setChapterName('');
                                setChapterError(null);
                              }}
                              className={buttonClass('secondary', 'sm')}
                            >
                              <Plus className="h-3.5 w-3.5" /> Thêm chương cho môn này
                            </button>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}

          <p className={cn(hintClass, 'mt-4')}>
            Lưu ý: không thể xóa môn học đang còn bài đăng (kể cả bài chờ duyệt hoặc riêng tư). Xóa chương không xóa bài — các bài
            trong chương sẽ chuyển về “Chưa phân chương”.
          </p>
        </section>
      ) : null}

      {/* Modal thêm / sửa môn học */}
      <Modal
        open={subjectForm !== null}
        onClose={() => {
          if (!subjectBusy) setSubjectForm(null);
        }}
        title={subjectForm?.mode === 'create' ? 'Thêm môn học mới' : 'Chỉnh sửa môn học'}
        description={
          subjectForm?.mode === 'create'
            ? 'Môn học mới sẽ xuất hiện trong cây phân loại, bộ lọc và trang đăng bài.'
            : 'Thay đổi áp dụng ngay cho mọi bài đăng thuộc môn này.'
        }
        size="lg"
        footer={
          <>
            <button type="button" onClick={() => setSubjectForm(null)} disabled={subjectBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="submit" form="subject-form" disabled={subjectBusy} className={buttonClass('primary', 'sm')}>
              {subjectBusy ? <Spinner label="Đang lưu…" /> : subjectForm?.mode === 'create' ? 'Tạo môn học' : 'Lưu thay đổi'}
            </button>
          </>
        }
      >
        {subjectForm ? (
          <form id="subject-form" onSubmit={submitSubject} className="space-y-4">
            {subjectError ? <Alert tone="error">{subjectError}</Alert> : null}
            <div>
              <label htmlFor="subject-name" className={labelClass}>
                Tên môn học <span className="text-coral">*</span>
              </label>
              <input
                id="subject-name"
                value={subjectForm.name}
                onChange={(event) => setSubjectForm((prev) => (prev ? { ...prev, name: event.target.value } : prev))}
                minLength={2}
                maxLength={120}
                required
                placeholder="VD: Xác suất thống kê"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="subject-desc" className={labelClass}>
                Mô tả <span className="font-normal text-ink-muted">(không bắt buộc)</span>
              </label>
              <textarea
                id="subject-desc"
                value={subjectForm.description}
                onChange={(event) =>
                  setSubjectForm((prev) => (prev ? { ...prev, description: event.target.value } : prev))
                }
                maxLength={500}
                rows={3}
                placeholder="Giới thiệu ngắn về nội dung môn học…"
                className={textareaClass}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <span className={labelClass}>Màu nhận diện</span>
                <ColorSwatches
                  value={subjectForm.color}
                  onChange={(color) => setSubjectForm((prev) => (prev ? { ...prev, color } : prev))}
                  options={SUBJECT_COLOR_OPTIONS}
                />
              </div>
              <div>
                <label htmlFor="subject-icon" className={labelClass}>
                  Biểu tượng
                </label>
                <select
                  id="subject-icon"
                  value={subjectForm.icon}
                  onChange={(event) => setSubjectForm((prev) => (prev ? { ...prev, icon: event.target.value } : prev))}
                  className={selectClass}
                >
                  {SUBJECT_ICON_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {/* Xem trước */}
            <div className="rounded-xl border border-line bg-paper/50 p-3.5">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-muted">Xem trước</p>
              <div className="mt-2 flex items-center gap-3">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{ background: `${subjectForm.color}1f`, color: subjectForm.color }}
                >
                  <SubjectIcon icon={subjectForm.icon} className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-semibold text-ink">{subjectForm.name.trim() || 'Tên môn học'}</p>
                  <p className="line-clamp-1 text-xs text-ink-muted">{subjectForm.description.trim() || 'Mô tả ngắn về môn học'}</p>
                </div>
              </div>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Modal xác nhận xóa môn / chương */}
      <Modal
        open={confirm !== null}
        onClose={() => {
          if (!confirmBusy) setConfirm(null);
        }}
        title={confirm?.kind === 'subject' ? 'Xóa môn học?' : 'Xóa chương?'}
        description={
          confirm?.kind === 'subject'
            ? 'Môn học chỉ xóa được khi chưa có bài đăng nào (kể cả bài chờ duyệt, bị ẩn hay riêng tư). Các chương bên trong cũng bị xóa theo.'
            : 'Bài đăng trong chương này không bị xóa — chúng sẽ chuyển về trạng thái “Chưa phân chương”.'
        }
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setConfirm(null)} disabled={confirmBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="button" onClick={() => void confirmDelete()} disabled={confirmBusy} className={buttonClass('danger', 'sm')}>
              {confirmBusy ? <Spinner label="Đang xóa…" /> : confirm?.kind === 'subject' ? 'Xóa môn học' : 'Xóa chương'}
            </button>
          </>
        }
      >
        {confirmError ? (
          <Alert tone="error">{confirmError}</Alert>
        ) : confirm ? (
          confirm.kind === 'subject' ? (
            <p className="text-sm leading-relaxed text-ink-soft">
              Bạn sắp xóa môn <strong className="text-ink">“{confirm.name}”</strong> gồm {confirm.chapterCount ?? 0} chương và{' '}
              {confirm.postCount ?? 0} bài đăng. Hành động này không thể hoàn tác.
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-ink-soft">
              Bạn sắp xóa chương <strong className="text-ink">“{confirm.name}”</strong> trong môn {confirm.subjectName}.{' '}
              {confirm.postCount ?? 0} bài đang gắn với chương này sẽ không còn thuộc chương nào.
            </p>
          )
        ) : null}
      </Modal>
    </div>
  );
}
