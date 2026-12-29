'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Crown,
  FolderPlus,
  Lock,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch, errorMessage } from '@/lib/client-api';
import { formatDate, timeAgo } from '@/lib/format';
import type { GroupMember, GroupSummary } from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, hintClass, inputClass, labelClass, textareaClass } from '@/components/ui/styles';
import { cn } from '@/lib/cn';

export function GroupsView({
  initialGroups,
  currentUserId,
}: {
  initialGroups: GroupSummary[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupSummary[]>(initialGroups);
  const [selectedId, setSelectedId] = useState<string | null>(initialGroups[0]?.id ?? null);
  const selected = groups.find((g) => g.id === selectedId) ?? null;
  const isOwner = Boolean(selected && selected.ownerId === currentUserId);

  // Tạo / sửa nhóm
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Xóa nhóm
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Thành viên
  const [memberEmail, setMemberEmail] = useState('');
  const [memberBusy, setMemberBusy] = useState(false);
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberNotice, setMemberNotice] = useState<string | null>(null);

  function openCreate() {
    setFormMode('create');
    setName('');
    setDescription('');
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit() {
    if (!selected) return;
    setFormMode('edit');
    setName(selected.name);
    setDescription(selected.description);
    setFormError(null);
    setFormOpen(true);
  }

  function selectGroup(id: string) {
    setSelectedId(id);
    setMemberEmail('');
    setMemberError(null);
    setMemberNotice(null);
  }

  async function submitForm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (cleanName.length < 3) {
      setFormError('Tên nhóm phải có ít nhất 3 ký tự.');
      return;
    }
    setFormBusy(true);
    setFormError(null);
    try {
      if (formMode === 'create') {
        const data = await apiFetch<{ group: GroupSummary }>('/api/groups', {
          method: 'POST',
          body: { name: cleanName, description: description.trim() },
        });
        setGroups((prev) => [data.group, ...prev]);
        setSelectedId(data.group.id);
        setMemberEmail('');
        setMemberError(null);
        setMemberNotice(null);
      } else if (selected) {
        const data = await apiFetch<{ group: GroupSummary }>(`/api/groups/${selected.id}`, {
          method: 'PATCH',
          body: { name: cleanName, description: description.trim() },
        });
        setGroups((prev) => prev.map((g) => (g.id === data.group.id ? data.group : g)));
      }
      setFormOpen(false);
      router.refresh();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setFormBusy(false);
    }
  }

  async function confirmDelete() {
    if (!selected) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/groups/${selected.id}`, { method: 'DELETE' });
      const remaining = groups.filter((g) => g.id !== selected.id);
      setGroups(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setDeleteOpen(false);
      setMemberError(null);
      setMemberNotice(null);
      router.refresh();
    } catch (err) {
      setDeleteError(errorMessage(err));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function addMember(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const email = memberEmail.trim();
    if (!email) {
      setMemberError('Vui lòng nhập email thành viên.');
      return;
    }
    setMemberBusy(true);
    setMemberError(null);
    setMemberNotice(null);
    try {
      const data = await apiFetch<{ member: GroupMember }>(`/api/groups/${selected.id}/members`, {
        method: 'POST',
        body: { email },
      });
      setGroups((prev) =>
        prev.map((g) =>
          g.id === selected.id
            ? {
                ...g,
                memberCount: g.memberCount + 1,
                members: [...(g.members ?? []), data.member],
              }
            : g,
        ),
      );
      setMemberEmail('');
      setMemberNotice(`Đã thêm ${data.member.displayName} vào nhóm.`);
      router.refresh();
    } catch (err) {
      setMemberError(errorMessage(err));
    } finally {
      setMemberBusy(false);
    }
  }

  async function removeMember(member: GroupMember) {
    if (!selected) return;
    setMemberBusyId(member.userId);
    setMemberError(null);
    setMemberNotice(null);
    try {
      await apiFetch(`/api/groups/${selected.id}/members?userId=${member.userId}`, { method: 'DELETE' });
      setGroups((prev) =>
        prev.map((g) =>
          g.id === selected.id
            ? {
                ...g,
                memberCount: Math.max(0, g.memberCount - 1),
                members: (g.members ?? []).filter((m) => m.userId !== member.userId),
              }
            : g,
        ),
      );
      setMemberNotice(`Đã xóa ${member.displayName} khỏi nhóm.`);
      router.refresh();
    } catch (err) {
      setMemberError(errorMessage(err));
    } finally {
      setMemberBusyId(null);
    }
  }

  return (
    <>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">
          Bạn đang tham gia <strong className="text-ink">{groups.length}</strong> nhóm
          {groups.length > 0 ? ' — chọn một nhóm để xem và quản lý thành viên.' : '.'}
        </p>
        <button type="button" onClick={openCreate} className={buttonClass('primary', 'md')}>
          <Plus className="h-4 w-4" /> Tạo nhóm mới
        </button>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={Users}
          tone="cobalt"
          title="Bạn chưa tham gia nhóm học nào"
          description="Tạo nhóm cho lớp của bạn để chia sẻ đề thi, tài liệu nội bộ chỉ thành viên trong nhóm xem được. Bạn là trưởng nhóm và có thể thêm thành viên bằng email."
          action={
            <button type="button" onClick={openCreate} className={buttonClass('primary', 'md')}>
              <Plus className="h-4 w-4" /> Tạo nhóm đầu tiên
            </button>
          }
        />
      ) : (
        <div className="mt-6 grid gap-7 lg:grid-cols-[320px_minmax(0,1fr)]">
          {/* Danh sách nhóm */}
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-line bg-card p-4 shadow-card">
              <p className="flex items-center gap-2 px-1 font-display text-base font-semibold text-ink">
                <Users className="h-4 w-4 text-plum" /> Nhóm của tôi
              </p>
              <nav className="mt-3 space-y-1.5" aria-label="Danh sách nhóm">
                {groups.map((group) => {
                  const active = group.id === selectedId;
                  const owner = group.ownerId === currentUserId;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      onClick={() => selectGroup(group.id)}
                      aria-current={active ? 'true' : undefined}
                      className={cn(
                        'block w-full rounded-xl border px-3.5 py-3 text-left transition-all',
                        active
                          ? 'border-plum/40 bg-plum-soft/60 shadow-sm'
                          : 'border-transparent hover:border-line hover:bg-paper/60',
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                            active ? 'bg-plum text-white' : 'bg-plum-soft text-plum',
                          )}
                        >
                          <Users className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={cn('block truncate text-sm font-semibold', active ? 'text-plum' : 'text-ink')}>
                            {group.name}
                          </span>
                          <span className="mt-0.5 flex items-center gap-2 text-[11px] font-medium text-ink-muted">
                            <span>{group.memberCount} thành viên</span>
                            <span>·</span>
                            <span>{group.postCount} bài</span>
                          </span>
                        </span>
                        {owner ? <Crown className="h-3.5 w-3.5 shrink-0 text-amber" aria-label="Trưởng nhóm" /> : null}
                      </div>
                    </button>
                  );
                })}
              </nav>
              <p className={cn(hintClass, 'px-1')}>
                Chỉ trưởng nhóm mới thêm/xóa thành viên, sửa hoặc xóa nhóm. Thành viên có thể đăng bài với quyền xem
                “Nhóm / Lớp”.
              </p>
            </div>
          </aside>

          {/* Chi tiết nhóm */}
          <div className="min-w-0">
            {selected ? (
              <div className="space-y-5">
                <section className="relative overflow-hidden rounded-2xl border border-line bg-card p-5 pt-6 shadow-card sm:p-6 sm:pt-7">
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-plum to-cobalt" />
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-2xl font-semibold leading-tight text-ink">{selected.name}</h2>
                        {isOwner ? (
                          <Badge tone="amber" size="sm">
                            <Crown className="h-3 w-3" /> Trưởng nhóm
                          </Badge>
                        ) : (
                          <Badge tone="plum" size="sm">
                            Thành viên
                          </Badge>
                        )}
                        <Badge tone="neutral" size="sm">
                          <Lock className="h-3 w-3" /> Nội bộ nhóm
                        </Badge>
                      </div>
                      <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-soft">
                        {selected.description || 'Nhóm này chưa có mô tả.'}
                      </p>
                      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                        <span>
                          Trưởng nhóm: <strong className="font-semibold text-ink-soft">{selected.ownerName}</strong>
                        </span>
                        <span>Tạo {formatDate(selected.createdAt)}</span>
                        <span>{selected.memberCount} thành viên</span>
                        <span>{selected.postCount} bài đăng công khai trong nhóm</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Link href="/submit" className={buttonClass('secondary', 'sm')}>
                        <Plus className="h-3.5 w-3.5" /> Đăng bài cho nhóm
                      </Link>
                      {isOwner ? (
                        <>
                          <button type="button" onClick={openEdit} className={buttonClass('soft', 'sm')}>
                            <Pencil className="h-3.5 w-3.5" /> Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteOpen(true);
                            }}
                            className={buttonClass('danger', 'sm')}
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Xóa nhóm
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <Alert tone="info" className="mt-5">
                    Bài đăng ở chế độ <strong>Nhóm / Lớp</strong> chỉ thành viên của nhóm mới xem được. Khi đăng bài, hãy chọn
                    quyền xem “Nhóm / Lớp” và chọn <strong>{selected.name}</strong>.
                  </Alert>
                </section>

                {/* Thành viên */}
                <section className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
                      <Users className="h-5 w-5 text-plum" /> Thành viên
                      <span className="text-ink-muted">({(selected.members ?? []).length})</span>
                    </h3>
                  </div>

                  {isOwner ? (
                    <form onSubmit={addMember} className="mt-4 rounded-xl border border-dashed border-line-strong bg-paper/50 p-3.5">
                      <label htmlFor="add-member-email" className={labelClass}>
                        Thêm thành viên bằng email
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id="add-member-email"
                          type="email"
                          value={memberEmail}
                          onChange={(event) => setMemberEmail(event.target.value)}
                          placeholder="email@vohoc.vn"
                          autoComplete="off"
                          className={cn(inputClass, 'sm:flex-1')}
                        />
                        <button type="submit" disabled={memberBusy} className={buttonClass('ink', 'md', 'shrink-0')}>
                          {memberBusy ? <Spinner label="Đang thêm…" /> : (
                            <>
                              <UserPlus className="h-4 w-4" /> Thêm vào nhóm
                            </>
                          )}
                        </button>
                      </div>
                      <p className={hintClass}>
                        Người dùng cần có tài khoản Vở Học. Tài khoản demo: an@vohoc.vn, linh@vohoc.vn, duc@vohoc.vn,
                        ha@vohoc.vn, mod@vohoc.vn.
                      </p>
                    </form>
                  ) : (
                    <p className="mt-2 text-sm text-ink-soft">
                      Chỉ trưởng nhóm <strong className="text-ink">{selected.ownerName}</strong> mới có thể thêm hoặc xóa thành
                      viên.
                    </p>
                  )}

                  {memberError ? <Alert tone="error" className="mt-3">{memberError}</Alert> : null}
                  {memberNotice ? <Alert tone="success" className="mt-3">{memberNotice}</Alert> : null}

                  <ul className="mt-4 divide-y divide-line/80">
                    {(selected.members ?? []).map((member) => (
                      <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3">
                        <Avatar name={member.displayName} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                            {member.displayName}
                            {member.userId === currentUserId ? (
                              <span className="rounded-full bg-cobalt-soft px-2 py-0.5 text-[10px] font-bold text-cobalt">Bạn</span>
                            ) : null}
                            {member.role === 'owner' ? (
                              <Badge tone="amber" size="xs">
                                <Crown className="h-3 w-3" /> Trưởng nhóm
                              </Badge>
                            ) : null}
                          </p>
                          <p className="truncate text-xs text-ink-muted">
                            {member.email} · tham gia {timeAgo(member.joinedAt)}
                          </p>
                        </div>
                        {isOwner && member.role !== 'owner' ? (
                          <button
                            type="button"
                            onClick={() => void removeMember(member)}
                            disabled={memberBusyId === member.userId}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                            title={`Xóa ${member.displayName} khỏi nhóm`}
                          >
                            {memberBusyId === member.userId ? <Spinner className="h-3.5 w-3.5" /> : <UserMinus className="h-3.5 w-3.5" />}
                            Xóa khỏi nhóm
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            ) : (
              <EmptyState icon={FolderPlus} title="Chọn một nhóm để xem chi tiết" description="Chọn nhóm ở cột bên trái." />
            )}
          </div>
        </div>
      )}

      {/* Modal tạo / sửa nhóm */}
      <Modal
        open={formOpen}
        onClose={() => {
          if (!formBusy) setFormOpen(false);
        }}
        title={formMode === 'create' ? 'Tạo nhóm học mới' : 'Chỉnh sửa thông tin nhóm'}
        description={
          formMode === 'create'
            ? 'Bạn sẽ là trưởng nhóm và có thể thêm thành viên sau khi tạo.'
            : 'Chỉ trưởng nhóm mới nhìn thấy thao tác này.'
        }
        size="md"
        footer={
          <>
            <button type="button" onClick={() => setFormOpen(false)} disabled={formBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="submit" form="group-form" disabled={formBusy} className={buttonClass('primary', 'sm')}>
              {formBusy ? <Spinner label="Đang lưu…" /> : formMode === 'create' ? 'Tạo nhóm' : 'Lưu thay đổi'}
            </button>
          </>
        }
      >
        <form id="group-form" onSubmit={submitForm} className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          <div>
            <label htmlFor="group-name" className={labelClass}>
              Tên nhóm <span className="text-coral">*</span>
            </label>
            <input
              id="group-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={3}
              maxLength={100}
              required
              placeholder="VD: K65 – Giải tích 1 (HK1)"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="group-desc" className={labelClass}>
              Mô tả <span className="font-normal text-ink-muted">(không bắt buộc)</span>
            </label>
            <textarea
              id="group-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
              rows={4}
              placeholder="Nhóm ôn tập cho lớp nào, mục tiêu gì…"
              className={textareaClass}
            />
          </div>
        </form>
      </Modal>

      {/* Modal xóa nhóm */}
      <Modal
        open={deleteOpen}
        onClose={() => {
          if (!deleteBusy) setDeleteOpen(false);
        }}
        title="Xóa nhóm học?"
        description="Toàn bộ thành viên sẽ bị xóa khỏi nhóm và tất cả bài đăng trong nhóm cũng bị xóa theo. Hành động này không thể hoàn tác."
        size="sm"
        footer={
          <>
            <button type="button" onClick={() => setDeleteOpen(false)} disabled={deleteBusy} className={buttonClass('ghost', 'sm')}>
              Hủy
            </button>
            <button type="button" onClick={() => void confirmDelete()} disabled={deleteBusy} className={buttonClass('danger', 'sm')}>
              {deleteBusy ? <Spinner label="Đang xóa…" /> : 'Xóa nhóm vĩnh viễn'}
            </button>
          </>
        }
      >
        {deleteError ? (
          <Alert tone="error">{deleteError}</Alert>
        ) : selected ? (
          <p className="text-sm leading-relaxed text-ink-soft">
            Bạn sắp xóa nhóm <strong className="text-ink">“{selected.name}”</strong> gồm {selected.memberCount} thành viên và{' '}
            {selected.postCount} bài đăng đang công khai trong nhóm.
          </p>
        ) : null}
      </Modal>
    </>
  );
}
