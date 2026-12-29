'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Filter, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { buttonClass, inputClass, labelClass, selectClass } from '@/components/ui/styles';
import {
  ALLOWED_SCHOOL_YEARS,
  DIFFICULTY_LABELS,
  EXAM_TYPE_LABELS,
  EXAM_TYPES,
  POST_TYPES,
  POST_TYPE_LABELS,
} from '@/lib/constants';
import { cn } from '@/lib/cn';

export interface FilterFormProps {
  basePath: string;
  current: Record<string, string | undefined>;
  subjects?: Array<{ id: string; name: string }>;
  chapters?: Array<{ id: string; subjectId: string; name: string }>;
  tags?: Array<{ slug: string; name: string }>;
  /** Giá trị cố định luôn giữ trên URL (vd. scope=mine). */
  hidden?: Record<string, string | undefined>;
  /** Ẩn ô chọn môn (khi trang đã cố định môn). */
  hideSubject?: boolean;
  className?: string;
}

const CONTROL_NAMES = ['q', 'type', 'examType', 'difficulty', 'semester', 'year', 'sort', 'tag'] as const;

export function FilterForm({
  basePath,
  current,
  subjects = [],
  chapters = [],
  tags = [],
  hidden = {},
  hideSubject = false,
  className,
}: FilterFormProps) {
  const router = useRouter();
  const initialSubject = current.subjectId ?? '';
  const [subjectId, setSubjectId] = useState(initialSubject);
  const visibleChapters = hideSubject ? chapters : chapters.filter((c) => c.subjectId === subjectId);

  function go(params: URLSearchParams) {
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fd = new FormData(event.currentTarget);
    const sp = new URLSearchParams();
    for (const [key, value] of Object.entries(hidden)) {
      if (value) sp.set(key, value);
    }
    for (const [key, value] of fd.entries()) {
      const text = String(value).trim();
      if (text) sp.set(key, text);
    }
    go(sp);
  }

  function submitOnChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const form = event.currentTarget.form;
    if (form) form.requestSubmit();
  }

  const clearParams = new URLSearchParams();
  for (const [key, value] of Object.entries(hidden)) {
    if (value) clearParams.set(key, value);
  }
  const clearHref = clearParams.toString() ? `${basePath}?${clearParams.toString()}` : basePath;

  const hasActiveFilter = CONTROL_NAMES.some((key) => Boolean(current[key])) || Boolean(current.subjectId && !hideSubject) || Boolean(current.chapterId);

  return (
    <form
      onSubmit={handleSubmit}
      className={cn('rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5', className)}
      role="search"
      aria-label="Lọc bài đăng"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-display text-base font-semibold text-ink">
          <SlidersHorizontal className="h-4 w-4 text-cobalt" />
          Bộ lọc tìm kiếm
        </p>
        {hasActiveFilter ? (
          <a href={clearHref} className="inline-flex items-center gap-1 text-xs font-semibold text-coral transition-colors hover:text-danger">
            <RotateCcw className="h-3.5 w-3.5" /> Xóa bộ lọc
          </a>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3.5 md:grid-cols-4">
        <div className="md:col-span-2">
          <label htmlFor="filter-q" className={labelClass}>
            Từ khóa
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              id="filter-q"
              name="q"
              type="search"
              defaultValue={current.q ?? ''}
              placeholder="Tìm theo tiêu đề, nội dung (không dấu vẫn tìm được)…"
              className={cn(inputClass, 'pl-9')}
            />
          </div>
        </div>

        {!hideSubject ? (
          <div>
            <label htmlFor="filter-subject" className={labelClass}>
              Môn học
            </label>
            <select
              id="filter-subject"
              name="subjectId"
              value={subjectId}
              onChange={(event) => setSubjectId(event.target.value)}
              className={selectClass}
            >
              <option value="">Tất cả môn</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className={cn(hideSubject && 'md:col-span-2')}>
          <label htmlFor="filter-chapter" className={labelClass}>
            Chương / chủ đề
          </label>
          <select
            key={subjectId || 'all'}
            id="filter-chapter"
            name="chapterId"
            defaultValue={current.chapterId ?? ''}
            className={selectClass}
            disabled={visibleChapters.length === 0}
          >
            <option value="">{visibleChapters.length === 0 ? 'Chọn môn để xem chương' : 'Tất cả chương'}</option>
            {visibleChapters.map((chapter) => (
              <option key={chapter.id} value={chapter.id}>
                {chapter.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-type" className={labelClass}>
            Loại nội dung
          </label>
          <select
            id="filter-type"
            name="type"
            defaultValue={current.type ?? ''}
            onChange={submitOnChange}
            className={selectClass}
          >
            <option value="">Tất cả loại</option>
            {POST_TYPES.map((type) => (
              <option key={type} value={type}>
                {POST_TYPE_LABELS[type]}
              </option>
            ))}
            <option value="solutions">Bài đã có lời giải</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-exam" className={labelClass}>
            Loại đề
          </label>
          <select
            id="filter-exam"
            name="examType"
            defaultValue={current.examType ?? ''}
            onChange={submitOnChange}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {EXAM_TYPES.map((examType) => (
              <option key={examType} value={examType}>
                {EXAM_TYPE_LABELS[examType]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-difficulty" className={labelClass}>
            Độ khó
          </label>
          <select
            id="filter-difficulty"
            name="difficulty"
            defaultValue={current.difficulty ?? ''}
            onChange={submitOnChange}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {[1, 2, 3, 4, 5].map((level) => (
              <option key={level} value={level}>
                {level} · {DIFFICULTY_LABELS[level]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-semester" className={labelClass}>
            Học kỳ
          </label>
          <select
            id="filter-semester"
            name="semester"
            defaultValue={current.semester ?? ''}
            onChange={submitOnChange}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            <option value="1">Học kỳ 1</option>
            <option value="2">Học kỳ 2</option>
            <option value="3">Học kỳ hè</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-year" className={labelClass}>
            Năm học
          </label>
          <select
            id="filter-year"
            name="year"
            defaultValue={current.year ?? ''}
            onChange={submitOnChange}
            className={selectClass}
          >
            <option value="">Tất cả</option>
            {ALLOWED_SCHOOL_YEARS.map((year) => (
              <option key={year} value={year}>
                {year.replace('-', '–')}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-tag" className={labelClass}>
            Tag
          </label>
          <select id="filter-tag" name="tag" defaultValue={current.tag ?? ''} onChange={submitOnChange} className={selectClass}>
            <option value="">Tất cả tag</option>
            {tags.map((tag) => (
              <option key={tag.slug} value={tag.slug}>
                #{tag.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-sort" className={labelClass}>
            Sắp xếp
          </label>
          <select id="filter-sort" name="sort" defaultValue={current.sort ?? ''} onChange={submitOnChange} className={selectClass}>
            <option value="">Mới nhất</option>
            <option value="relevant">Liên quan nhất</option>
            <option value="popular">Xem nhiều</option>
            <option value="votes">Nhiều lời giải hay</option>
            <option value="difficulty">Độ khó tăng dần</option>
          </select>
        </div>

        <div className="flex items-end md:col-span-2">
          <button type="submit" className={buttonClass('primary', 'md', 'w-full sm:w-auto')}>
            <Filter className="h-4 w-4" />
            Áp dụng bộ lọc
          </button>
        </div>
      </div>
    </form>
  );
}
