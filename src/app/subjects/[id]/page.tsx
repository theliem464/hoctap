import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BookOpen, Layers, MessageSquare, Plus, SearchX, Users } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { getSubjectDetail, listPopularTags } from '@/lib/services/subjects';
import { listPosts } from '@/lib/services/posts';
import { parsePostFilters } from '@/lib/validation';
import { SubjectIcon } from '@/components/SubjectIcon';
import { PostCard } from '@/components/PostCard';
import { FilterForm } from '@/components/FilterForm';
import { Pagination } from '@/components/ui/Pagination';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonClass } from '@/components/ui/styles';
import { hrefWith } from '@/lib/url';
import { cn } from '@/lib/cn';

type SearchParams = Record<string, string | string[] | undefined>;
function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const data = await getSubjectDetail(db, id);
  return { title: data ? data.subject.name : 'Không tìm thấy môn học' };
}

export default async function SubjectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const db = await getDb();
  const detail = await getSubjectDetail(db, id);
  if (!detail) notFound();

  const user = await getCurrentUser();
  const viewer = user ? { id: user.id, role: user.role } : null;
  const filters = parsePostFilters(sp);
  const activeChapterId = first(sp.chapterId);

  const [result, tags] = await Promise.all([
    listPosts(db, { ...filters, subjectId: detail.subject.id, chapterId: filters.chapterId }, viewer),
    listPopularTags(db, 40),
  ]);

  const { subject, chapters, stats } = detail;
  const current = {
    q: first(sp.q),
    chapterId: activeChapterId,
    type: first(sp.type),
    examType: first(sp.examType),
    difficulty: first(sp.difficulty),
    semester: first(sp.semester),
    year: first(sp.year),
    tag: first(sp.tag),
    sort: first(sp.sort),
  };
  const basePath = `/subjects/${subject.slug}`;
  const totalPages = Math.max(1, result.totalPages);
  const page = Math.min(Math.max(1, result.page), totalPages);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link href="/subjects" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-soft transition-colors hover:text-cobalt">
        <ArrowLeft className="h-4 w-4" /> Tất cả môn học
      </Link>

      {/* Banner môn học */}
      <section className="relative mt-4 overflow-hidden rounded-3xl border border-line bg-card shadow-card">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ background: `linear-gradient(135deg, ${subject.color}1f 0%, transparent 55%)` }}
        />
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: subject.color }} />
        <div className="relative flex flex-col gap-6 p-6 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4 sm:gap-5">
            <span
              className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl shadow-sm sm:h-20 sm:w-20"
              style={{ background: `${subject.color}1f`, color: subject.color }}
            >
              <SubjectIcon icon={subject.icon} className="h-8 w-8 sm:h-10 sm:w-10" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.14em]" style={{ color: subject.color }}>
                Môn học
              </p>
              <h1 className="mt-1 font-display text-3xl font-semibold leading-tight text-ink sm:text-4xl">{subject.name}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{subject.description}</p>
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-soft">
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="h-4 w-4 text-cobalt" /> <strong className="text-ink">{stats.posts}</strong> bài đăng
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare className="h-4 w-4 text-sage" /> <strong className="text-ink">{stats.solutions}</strong> lời giải
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-coral" /> <strong className="text-ink">{stats.contributors}</strong> người đóng góp
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-4 w-4 text-plum" /> <strong className="text-ink">{chapters.length}</strong> chương
                </span>
              </div>
            </div>
          </div>
          {user ? (
            <Link href={`/submit?subject=${subject.id}`} className={buttonClass('primary', 'lg', 'shrink-0')}>
              <Plus className="h-4 w-4" /> Đăng bài trong môn này
            </Link>
          ) : (
            <Link href="/login" className={buttonClass('secondary', 'lg', 'shrink-0')}>
              Đăng nhập để đăng bài
            </Link>
          )}
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[270px_minmax(0,1fr)]">
        {/* Cột chương */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-line bg-card p-4 shadow-card">
            <p className="flex items-center gap-2 px-1 font-display text-base font-semibold text-ink">
              <Layers className="h-4 w-4 text-cobalt" /> Chương / chủ đề
            </p>
            <nav className="mt-3 space-y-1" aria-label="Chương học">
              <Link
                href={basePath}
                className={cn(
                  'flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                  !activeChapterId ? 'bg-cobalt-soft text-cobalt' : 'text-ink-soft hover:bg-paper hover:text-ink',
                )}
              >
                Tất cả chương
                <span className="text-[11px] font-semibold text-ink-muted">{stats.posts}</span>
              </Link>
              {chapters.map((chapter, index) => (
                <Link
                  key={chapter.id}
                  href={`${basePath}?chapterId=${chapter.id}`}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                    activeChapterId === chapter.id ? 'bg-cobalt-soft text-cobalt' : 'text-ink-soft hover:bg-paper hover:text-ink',
                  )}
                >
                  <span className="line-clamp-2">
                    <span className="mr-1.5 text-[11px] font-bold text-ink-muted">{String(index + 1).padStart(2, '0')}</span>
                    {chapter.name}
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-ink-muted">{chapter.postCount ?? 0}</span>
                </Link>
              ))}
            </nav>
          </div>
        </aside>

        {/* Nội dung chính */}
        <div className="min-w-0">
          <FilterForm
            basePath={basePath}
            current={current}
            chapters={chapters.map((c) => ({ id: c.id, subjectId: c.subjectId, name: c.name }))}
            tags={tags.map((t) => ({ slug: t.slug, name: t.name }))}
            hideSubject
          />

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-soft">
              {result.total > 0 ? (
                <>
                  <span className="font-bold text-ink">{result.total}</span> bài đăng
                  {filters.chapterId ? (
                    <>
                      {' '}
                      trong chương <span className="font-semibold text-cobalt">{chapters.find((c) => c.id === filters.chapterId)?.name ?? 'đã chọn'}</span>
                    </>
                  ) : null}
                </>
              ) : (
                'Chưa có bài đăng phù hợp'
              )}
            </p>
          </div>

          {result.items.length === 0 ? (
            <EmptyState
              className="mt-5"
              icon={SearchX}
              title="Chưa có bài đăng trong mục này"
              description="Thử bỏ bớt bộ lọc hoặc là người đầu tiên chia sẻ tài liệu, đề bài cho môn học này."
              action={
                user ? (
                  <Link href={`/submit?subject=${subject.id}`} className={buttonClass('primary', 'md')}>
                    <Plus className="h-4 w-4" /> Đăng bài mới
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="mt-5 grid gap-5 md:grid-cols-2">
                {result.items.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
              <Pagination
                className="mt-8"
                page={page}
                totalPages={totalPages}
                total={result.total}
                pageSize={result.pageSize}
                hrefForPage={(p) => hrefWith(basePath, sp, { page: p > 1 ? p : undefined })}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
