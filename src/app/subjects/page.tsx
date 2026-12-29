import Link from 'next/link';
import { ArrowRight, BookOpen, FolderOpen } from 'lucide-react';
import { getDb } from '@/lib/db';
import { listSubjectsWithChapters } from '@/lib/services/subjects';
import { SubjectIcon } from '@/components/SubjectIcon';
import { buttonClass } from '@/components/ui/styles';

export const metadata = { title: 'Môn học' };

export default async function SubjectsPage() {
  const db = await getDb();
  const subjects = await listSubjectsWithChapters(db);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">Cây phân loại</p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-ink sm:text-4xl">Môn học</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Mỗi môn học được chia thành các chương/chủ đề, bên trong gồm lý thuyết, đề bài, lời giải và đề thi thử.
          </p>
        </div>
        <Link href="/posts" className={buttonClass('secondary', 'md')}>
          <BookOpen className="h-4 w-4" /> Xem tất cả bài đăng
        </Link>
      </div>

      {subjects.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-line-strong bg-card/70 px-6 py-14 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-ink-muted" />
          <p className="mt-3 font-display text-lg font-semibold text-ink">Chưa có môn học nào</p>
          <p className="mt-1 text-sm text-ink-soft">Quản trị viên có thể thêm môn học trong trang Quản trị.</p>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          {subjects.map((subject) => (
            <section
              key={subject.id}
              className="relative overflow-hidden rounded-2xl border border-line bg-card p-6 pt-7 shadow-card transition-shadow hover:shadow-lift"
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: subject.color }} />
              <div className="flex items-start gap-4">
                <span
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
                  style={{ background: `${subject.color}18`, color: subject.color }}
                >
                  <SubjectIcon icon={subject.icon} className="h-7 w-7" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="font-display text-2xl font-semibold leading-tight text-ink">
                      <Link href={`/subjects/${subject.slug}`} className="hover:text-cobalt">
                        {subject.name}
                      </Link>
                    </h2>
                    <div className="flex shrink-0 items-center gap-2 text-xs font-semibold">
                      <span className="rounded-full bg-cobalt-soft px-2.5 py-1 text-cobalt">{subject.postCount ?? 0} bài</span>
                      <span className="rounded-full bg-paper-deep px-2.5 py-1 text-ink-soft">{subject.chapters.length} chương</span>
                    </div>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{subject.description}</p>
                </div>
              </div>

              {subject.chapters.length > 0 ? (
                <ul className="mt-5 grid gap-2 border-t border-line/80 pt-4 sm:grid-cols-2">
                  {subject.chapters.map((chapter) => (
                    <li key={chapter.id}>
                      <Link
                        href={`/subjects/${subject.slug}?chapterId=${chapter.id}`}
                        className="group flex items-center justify-between gap-2 rounded-xl border border-transparent bg-paper/60 px-3 py-2 text-sm text-ink-soft transition-colors hover:border-cobalt/25 hover:bg-cobalt-soft/50 hover:text-cobalt"
                      >
                        <span className="line-clamp-1 font-medium">{chapter.name}</span>
                        <span className="shrink-0 text-[11px] font-semibold text-ink-muted group-hover:text-cobalt">
                          {chapter.postCount ?? 0}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-5 border-t border-line/80 pt-4 text-sm text-ink-muted">Chưa có chương nào.</p>
              )}

              <div className="mt-5 flex items-center justify-end">
                <Link href={`/subjects/${subject.slug}`} className={buttonClass('soft', 'sm')}>
                  Vào môn học <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
