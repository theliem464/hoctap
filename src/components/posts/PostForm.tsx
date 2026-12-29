'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  FileText,
  Globe2,
  HelpCircle,
  Lock,
  PenLine,
  Plus,
  Save,
  Send,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, ApiClientError, errorMessage } from '@/lib/client-api';
import {
  ALLOWED_SCHOOL_YEARS,
  DIFFICULTY_LABELS,
  EXAM_TYPE_LABELS,
  EXAM_TYPES,
  MAX_ATTACHMENTS,
  POST_TYPES,
  POST_TYPE_DESCRIPTIONS,
  POST_TYPE_LABELS,
  VISIBILITIES,
  VISIBILITY_DESCRIPTIONS,
  VISIBILITY_LABELS,
} from '@/lib/constants';
import type {
  Attachment,
  Chapter,
  ContentStatus,
  ExamType,
  PostType,
  Subject,
  Visibility,
} from '@/lib/types';
import { Alert } from '@/components/ui/Alert';
import { Spinner } from '@/components/ui/Spinner';
import { buttonClass, hintClass, inputClass, labelClass, selectClass, textareaClass } from '@/components/ui/styles';
import { Markdown } from '@/components/Markdown';
import { AttachmentPicker } from '@/components/upload/AttachmentPicker';
import { cn } from '@/lib/cn';

export interface PostFormInitial {
  title: string;
  bodyMd: string;
  subjectId: string;
  chapterId: string | null;
  type: PostType;
  visibility: Visibility;
  groupId: string | null;
  examType: ExamType | null;
  difficulty: number;
  semester: number | null;
  schoolYear: string | null;
  tagNames: string[];
  attachments: Attachment[];
  status: ContentStatus;
}

const TYPE_ICON: Record<PostType, typeof BookOpen> = {
  theory: BookOpen,
  problem: PenLine,
  exam: FileText,
};

const VIS_ICON: Record<Visibility, typeof Globe2> = {
  public: Globe2,
  group: Users,
  private: Lock,
};

function ErrorList({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof ApiClientError && error.details.length > 0) {
    return (
      <Alert tone="error" title={error.message} className="mb-5">
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
          {error.details.map((detail, index) => (
            <li key={`${detail.path}-${index}`}>{detail.message}</li>
          ))}
        </ul>
      </Alert>
    );
  }
  return <Alert tone="error" className="mb-5">{errorMessage(error)}</Alert>;
}

export function PostForm({
  mode,
  postId,
  subjects,
  groups,
  initial,
  defaultSubjectId,
  willAutoPublish = false,
  cancelHref,
}: {
  mode: 'create' | 'edit';
  postId?: string;
  subjects: Array<Subject & { chapters: Chapter[] }>;
  groups: Array<{ id: string; name: string; myRole: 'owner' | 'member' }>;
  initial?: PostFormInitial;
  defaultSubjectId?: string;
  willAutoPublish?: boolean;
  cancelHref: string;
}) {
  const router = useRouter();
  const firstSubject = subjects.find((s) => s.id === (initial?.subjectId ?? defaultSubjectId)) ?? subjects[0];
  const [title, setTitle] = useState(initial?.title ?? '');
  const [bodyMd, setBodyMd] = useState(initial?.bodyMd ?? '');
  const [subjectId, setSubjectId] = useState(firstSubject?.id ?? '');
  const [chapterId, setChapterId] = useState(initial?.chapterId ?? '');
  const [type, setType] = useState<PostType>(initial?.type ?? 'problem');
  const [examType, setExamType] = useState<ExamType | ''>(initial?.examType ?? '');
  const [visibility, setVisibility] = useState<Visibility>(initial?.visibility ?? 'public');
  const [groupId, setGroupId] = useState(initial?.groupId ?? '');
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? 2);
  const [semester, setSemester] = useState(initial?.semester ? String(initial.semester) : '');
  const [schoolYear, setSchoolYear] = useState(initial?.schoolYear ?? '');
  const [tags, setTags] = useState<string[]>(initial?.tagNames ?? []);
  const [tagInput, setTagInput] = useState('');
  const [attachmentIds, setAttachmentIds] = useState<string[]>(initial?.attachments.map((a) => a.id) ?? []);
  const [uploading, setUploading] = useState(false);
  const [editNote, setEditNote] = useState('');
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const selectedSubject = subjects.find((s) => s.id === subjectId);
  const chapterOptions = selectedSubject?.chapters ?? [];

  function handleSubjectChange(nextId: string) {
    setSubjectId(nextId);
    setChapterId('');
  }

  function commitTags(raw: string) {
    const pieces = raw
      .split(/[,\n]/)
      .map((piece) => piece.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 30))
      .filter(Boolean);
    if (pieces.length === 0) {
      setTagInput('');
      return;
    }
    setTags((prev) => {
      const next = [...prev];
      for (const piece of pieces) {
        if (next.length >= 8) break;
        if (!next.some((tag) => tag.toLocaleLowerCase('vi') === piece.toLocaleLowerCase('vi'))) next.push(piece);
      }
      return next;
    });
    setTagInput('');
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (title.trim().length < 8) {
      setError(new Error('Tiêu đề phải có ít nhất 8 ký tự.'));
      return;
    }
    if (!subjectId) {
      setError(new Error('Vui lòng chọn môn học.'));
      return;
    }
    if (!bodyMd.trim()) {
      setError(new Error('Vui lòng nhập nội dung bài đăng.'));
      return;
    }
    if (visibility === 'group' && !groupId) {
      setError(new Error('Vui lòng chọn nhóm/lớp cho bài đăng ở chế độ Nhóm / Lớp.'));
      return;
    }

    // Gộp tag đang gõ dở (nếu có) vào danh sách gửi đi.
    const pending = tagInput.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 30);
    const finalTags = [...tags];
    if (pending && finalTags.length < 8 && !finalTags.some((t) => t.toLocaleLowerCase('vi') === pending.toLocaleLowerCase('vi'))) {
      finalTags.push(pending);
    }

    const payload = {
      title: title.trim(),
      bodyMd: bodyMd.trim(),
      subjectId,
      chapterId: chapterId || null,
      type,
      visibility,
      groupId: visibility === 'group' ? groupId : null,
      examType: type === 'exam' && examType ? examType : null,
      difficulty,
      semester: semester ? Number(semester) : null,
      schoolYear: schoolYear || null,
      tagNames: finalTags,
      attachmentIds,
    };

    setBusy(true);
    try {
      if (mode === 'create') {
        const data = await apiFetch<{ post: { id: string; status: ContentStatus; pending: boolean } }>('/api/posts', {
          method: 'POST',
          body: payload,
        });
        router.push(`/posts/${data.post.id}`);
        router.refresh();
      } else {
        await apiFetch(`/api/posts/${postId}`, {
          method: 'PATCH',
          body: { ...payload, ...(editNote.trim() ? { editNote: editNote.trim() } : {}) },
        });
        router.push(`/posts/${postId}`);
        router.refresh();
      }
    } catch (err) {
      setError(err);
      setBusy(false);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const blocked = busy || uploading;

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <ErrorList error={error} />

      {/* Thông tin cơ bản */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">1. Thông tin bài đăng</h2>

        <div className="mt-4">
          <label htmlFor="post-title" className={labelClass}>
            Tiêu đề <span className="text-coral">*</span>
          </label>
          <input
            id="post-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            minLength={8}
            maxLength={220}
            required
            placeholder="VD: Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026"
            className={inputClass}
          />
          <p className={hintClass}>Từ 8 đến 220 ký tự. Ghi rõ môn, kỳ thi và năm học để mọi người dễ tìm thấy.</p>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="post-subject" className={labelClass}>
              Môn học <span className="text-coral">*</span>
            </label>
            <select
              id="post-subject"
              value={subjectId}
              onChange={(event) => handleSubjectChange(event.target.value)}
              className={selectClass}
            >
              {subjects.length === 0 ? <option value="">Chưa có môn học</option> : null}
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="post-chapter" className={labelClass}>
              Chương / chủ đề
            </label>
            <select
              id="post-chapter"
              value={chapterId}
              onChange={(event) => setChapterId(event.target.value)}
              disabled={chapterOptions.length === 0}
              className={selectClass}
            >
              <option value="">{chapterOptions.length === 0 ? 'Môn này chưa có chương' : 'Chưa phân chương'}</option>
              {chapterOptions.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Loại nội dung */}
        <fieldset className="mt-5">
          <legend className={labelClass}>Loại nội dung</legend>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {POST_TYPES.map((value) => {
              const Icon = TYPE_ICON[value];
              const active = type === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-all',
                    active ? 'border-cobalt bg-cobalt-soft/70 ring-2 ring-cobalt/15' : 'border-line bg-paper/40 hover:border-cobalt/30',
                  )}
                >
                  <input
                    type="radio"
                    name="type"
                    value={value}
                    checked={active}
                    onChange={() => {
                      setType(value);
                      if (value !== 'exam') setExamType('');
                    }}
                    className="sr-only"
                  />
                  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', active ? 'bg-cobalt text-white' : 'bg-card text-ink-soft')}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      {POST_TYPE_LABELS[value]}
                      {active ? <Check className="h-3.5 w-3.5 text-cobalt" /> : null}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{POST_TYPE_DESCRIPTIONS[value]}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {type === 'exam' ? (
            <div>
              <label htmlFor="post-exam-type" className={labelClass}>
                Loại đề thi
              </label>
              <select
                id="post-exam-type"
                value={examType}
                onChange={(event) => setExamType(event.target.value as ExamType | '')}
                className={selectClass}
              >
                <option value="">Chưa chọn</option>
                {EXAM_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {EXAM_TYPE_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label htmlFor="post-semester" className={labelClass}>
              Học kỳ
            </label>
            <select id="post-semester" value={semester} onChange={(event) => setSemester(event.target.value)} className={selectClass}>
              <option value="">Không chọn</option>
              <option value="1">Học kỳ 1</option>
              <option value="2">Học kỳ 2</option>
              <option value="3">Học kỳ hè</option>
            </select>
          </div>
          <div>
            <label htmlFor="post-year" className={labelClass}>
              Năm học
            </label>
            <select id="post-year" value={schoolYear} onChange={(event) => setSchoolYear(event.target.value)} className={selectClass}>
              <option value="">Không chọn</option>
              {ALLOWED_SCHOOL_YEARS.map((year) => (
                <option key={year} value={year}>
                  {year.replace('-', '–')}
                </option>
              ))}
            </select>
          </div>
          <div className={type !== 'exam' ? 'sm:col-span-2 lg:col-span-2' : ''}>
            <span className={labelClass}>Độ khó</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Độ khó">
              {[1, 2, 3, 4, 5].map((level) => {
                const active = difficulty === level;
                return (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDifficulty(level)}
                    title={DIFFICULTY_LABELS[level]}
                    className={cn(
                      'h-[42px] min-w-[42px] flex-1 rounded-xl border px-2 text-xs font-semibold transition-colors',
                      active ? 'border-cobalt bg-cobalt text-white shadow-sm' : 'border-line bg-paper/40 text-ink-soft hover:border-cobalt/40 hover:text-cobalt',
                    )}
                  >
                    {level}
                    <span className="mt-0.5 hidden block text-[10px] font-medium lg:block">{DIFFICULTY_LABELS[level]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Quyền riêng tư */}
        <fieldset className="mt-5">
          <legend className={labelClass}>Quyền xem</legend>
          <div className="grid gap-2.5 sm:grid-cols-3">
            {VISIBILITIES.map((value) => {
              const Icon = VIS_ICON[value];
              const active = visibility === value;
              return (
                <label
                  key={value}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-all',
                    active ? 'border-ink bg-paper ring-2 ring-ink/10' : 'border-line bg-paper/40 hover:border-ink/30',
                  )}
                >
                  <input
                    type="radio"
                    name="visibility"
                    value={value}
                    checked={active}
                    onChange={() => setVisibility(value)}
                    className="sr-only"
                  />
                  <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', active ? 'bg-ink text-white' : 'bg-card text-ink-soft')}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                      {VISIBILITY_LABELS[value]}
                      {active ? <Check className="h-3.5 w-3.5 text-ink" /> : null}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{VISIBILITY_DESCRIPTIONS[value]}</span>
                  </span>
                </label>
              );
            })}
          </div>

          {visibility === 'group' ? (
            <div className="mt-3.5 rounded-xl border border-plum/25 bg-plum-soft/50 p-3.5">
              {groups.length === 0 ? (
                <p className="text-sm text-ink-soft">
                  Bạn chưa là thành viên của nhóm nào.{' '}
                  <Link href="/groups" className="font-semibold text-cobalt hover:underline">
                    Tạo hoặc tham gia nhóm
                  </Link>{' '}
                  trước khi đăng bài riêng cho nhóm.
                </p>
              ) : (
                <>
                  <label htmlFor="post-group" className={labelClass}>
                    Chọn nhóm / lớp <span className="text-coral">*</span>
                  </label>
                  <select id="post-group" value={groupId} onChange={(event) => setGroupId(event.target.value)} className={selectClass}>
                    <option value="">— Chọn nhóm —</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                        {group.myRole === 'owner' ? ' (trưởng nhóm)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-xs text-ink-muted">Chỉ thành viên của nhóm mới xem được bài này. Nếu bạn rời nhóm, bạn sẽ không còn xem được bài.</p>
                </>
              )}
            </div>
          ) : null}
        </fieldset>

        {/* Trạng thái đăng */}
        {mode === 'create' ? (
          <Alert tone={visibility === 'private' ? 'info' : willAutoPublish ? 'success' : 'warning'} className="mt-5">
            {visibility === 'private'
              ? 'Bài riêng tư được đăng ngay và chỉ mình bạn xem được — không cần chờ duyệt.'
              : willAutoPublish
                ? 'Bài của bạn đủ điều kiện tin cậy nên sẽ được đăng công khai ngay sau khi gửi.'
                : 'Tài khoản mới cần được moderator duyệt trước khi bài hiển thị công khai. Bạn vẫn xem trước được bài ngay sau khi gửi; khi có 2 bài được duyệt, các bài sau sẽ tự động đăng ngay.'}
          </Alert>
        ) : initial?.status === 'rejected' ? (
          <Alert tone="warning" className="mt-5">
            Bài đang ở trạng thái “Bị từ chối”. Khi bạn lưu chỉnh sửa, bài sẽ được gửi duyệt lại.
          </Alert>
        ) : initial && initial.status !== 'published' ? (
          <Alert tone="info" className="mt-5">
            Trạng thái hiện tại: {initial.status === 'pending' ? 'Chờ duyệt' : 'Đã ẩn'} — chỉnh sửa không làm thay đổi trạng thái kiểm duyệt.
          </Alert>
        ) : null}
      </section>

      {/* Nội dung */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-semibold text-ink">2. Nội dung đề bài / tài liệu</h2>
            <p className="mt-0.5 text-sm text-ink-soft">Hỗ trợ Markdown (tiêu đề, danh sách, bảng, code) và công thức LaTeX.</p>
          </div>
          <div className="inline-flex rounded-xl border border-line bg-paper/60 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPreview(false)}
              className={cn('rounded-lg px-3 py-1.5 transition-colors', !preview ? 'bg-card text-ink shadow-sm' : 'text-ink-muted hover:text-ink')}
            >
              Viết
            </button>
            <button
              type="button"
              onClick={() => setPreview(true)}
              className={cn('inline-flex items-center gap-1 rounded-lg px-3 py-1.5 transition-colors', preview ? 'bg-card text-ink shadow-sm' : 'text-ink-muted hover:text-ink')}
            >
              <Eye className="h-3.5 w-3.5" /> Xem trước
            </button>
          </div>
        </div>

        <div className="mt-4">
          {preview ? (
            <div className="min-h-[280px] rounded-xl border border-line bg-paper/40 p-4 sm:p-5">
              {bodyMd.trim() ? <Markdown content={bodyMd} /> : <p className="text-sm text-ink-muted">Chưa có nội dung để xem trước.</p>}
            </div>
          ) : (
            <textarea
              id="post-body"
              value={bodyMd}
              onChange={(event) => setBodyMd(event.target.value)}
              rows={14}
              required
              maxLength={60000}
              aria-label="Nội dung bài đăng (Markdown)"
              placeholder={'## Đề bài\n\nCâu 1. Tính giới hạn $\\lim_{x \\to 0} \\frac{\\sin x}{x}$.\n\nCâu 2. Cho hàm số $f(x) = x^3 - 3x + 1$…\n\n> Gợi ý: dùng $$...$$ cho công thức hiển thị riêng dòng.'}
              className={cn(textareaClass, 'min-h-[300px] font-mono text-[13px] leading-relaxed')}
            />
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Công thức cùng dòng: <code className="rounded bg-paper px-1">$x^2 + 1$</code> · riêng dòng:{' '}
              <code className="rounded bg-paper px-1">$$\\int_0^1 x\\,dx$$</code>
            </span>
            <span>{bodyMd.length.toLocaleString('vi-VN')} / 60.000 ký tự</span>
          </div>
        </div>
      </section>

      {/* Tài liệu & tag */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">3. Tài liệu đính kèm &amp; tag</h2>

        <div className="mt-4">
          <p className={labelClass}>
            Tệp đính kèm <span className="font-normal text-ink-muted">(đề thi PDF, ảnh chụp đề, tài liệu… tối đa {MAX_ATTACHMENTS.post} tệp)</span>
          </p>
          <AttachmentPicker
            initial={initial?.attachments ?? []}
            max={MAX_ATTACHMENTS.post}
            onChange={setAttachmentIds}
            onPendingChange={setUploading}
          />
        </div>

        <div className="mt-5">
          <label htmlFor="post-tags" className={labelClass}>
            Tag <span className="font-normal text-ink-muted">(tối đa 8 tag, cách nhau bằng dấu phẩy hoặc Enter)</span>
          </label>
          <div className={cn(inputClass, 'flex flex-wrap items-center gap-1.5 py-2')}>
            {tags.map((tag) => (
              <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-cobalt-soft px-2 py-0.5 text-xs font-semibold text-cobalt">
                #{tag}
                <button
                  type="button"
                  onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                  aria-label={`Bỏ tag ${tag}`}
                  className="rounded p-0.5 transition-colors hover:bg-cobalt/15"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <div className="flex min-w-[140px] flex-1 items-center gap-1">
              <input
                id="post-tags"
                value={tagInput}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value.includes(',')) {
                    commitTags(value);
                  } else {
                    setTagInput(value);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitTags(tagInput);
                  } else if (event.key === 'Backspace' && !tagInput && tags.length > 0) {
                    setTags((prev) => prev.slice(0, -1));
                  }
                }}
                onBlur={() => {
                  if (tagInput.trim()) commitTags(tagInput);
                }}
                disabled={tags.length >= 8}
                maxLength={60}
                placeholder={tags.length >= 8 ? 'Đã đủ 8 tag' : tags.length === 0 ? 'vd: đạo hàm, giới hạn, đề giữa kỳ' : 'Thêm tag…'}
                className="min-w-[120px] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-ink-muted/80"
              />
              {tagInput.trim() && tags.length < 8 ? (
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => commitTags(tagInput)}
                  className={buttonClass('soft', 'xs')}
                >
                  <Plus className="h-3 w-3" /> Thêm
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Ghi chú chỉnh sửa + nút gửi */}
      <section className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-6">
        {mode === 'edit' ? (
          <div className="mb-5">
            <label htmlFor="post-edit-note" className={labelClass}>
              Ghi chú chỉnh sửa <span className="font-normal text-ink-muted">(không bắt buộc, lưu vào lịch sử phiên bản)</span>
            </label>
            <input
              id="post-edit-note"
              value={editNote}
              onChange={(event) => setEditNote(event.target.value)}
              maxLength={300}
              placeholder="VD: Bổ sung câu 4, sửa lỗi chính tả đề bài…"
              className={inputClass}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-muted sm:max-w-md">
            <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
            Kiểm tra lại môn học, chương và nội dung trước khi gửi. Bạn luôn có thể chỉnh sửa bài sau khi đăng — mỗi lần sửa sẽ được lưu thành phiên bản.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={cancelHref} className={buttonClass('ghost', 'md')}>
              Hủy
            </Link>
            <button type="submit" disabled={blocked} className={buttonClass('primary', 'lg')}>
              {busy ? (
                <Spinner label={mode === 'create' ? 'Đang đăng bài…' : 'Đang lưu…'} />
              ) : mode === 'create' ? (
                <>
                  <Send className="h-4 w-4" /> Đăng bài
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" /> Lưu thay đổi
                </>
              )}
            </button>
          </div>
        </div>
        {uploading ? <p className="mt-3 text-right text-xs font-semibold text-cobalt">Đang tải tệp lên, vui lòng đợi hoàn tất trước khi gửi…</p> : null}
      </section>
    </form>
  );
}
