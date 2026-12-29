import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BookOpen, Plus, SearchX } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { listPosts } from '@/lib/services/posts';
import { listSubjectsWithChapters, listPopularTags } from '@/lib/services/subjects';
import { parsePostFilters } from '@/lib/validation';
import { PostCard } from '@/components/PostCard';
import { FilterForm } from '@/components/FilterForm';
import { Pagination } from '@/components/ui/Pagination';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonClass } from '@/components/ui/styles';
import { hrefWith } from '@/lib/url';

export const metadata = { title: 'Thư viện đề & lời giải' };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const user = await getCurrentUser();
  const scope = first(sp.scope);
  const mine = scope === 'mine';
  if (mine && !user) redirect('/login?next=%2Fposts%3Fscope%3Dmine');

  const db = await getDb();
  const filters = parsePostFilters(sp);
  const viewer = user ? { id: user.id, role: user.role } : null;

  const [result, subjectTree, tags] = await Promise.all([
    mine && viewer ? listPosts(db, { ...filters, mine: true }, viewer) : listPosts(db, filters, viewer),
    listSubjectsWithChapters(db),
    listPopularTags(db, 40),
  ]);

  const subjects = subjectTree.map((s) => ({ id: s.id, name: s.name }));
  const chapters = subjectTree.flatMap((s) => s.chapters.map((c) => ({ id: c.id, subjectId: s.id, name: c.name })));
  const current = {
    q: first(sp.q),
    subjectId: first(sp.subjectId),
    chapterId: first(sp.chapterId),
    type: first(sp.type),
    examType: first(sp.examType),
    difficulty: first(sp.difficulty),
    semester: first(sp.semester),
    year: first(sp.year),
    tag: first(sp.tag),
    sort: first(sp.sort),
  };

  const totalPages = Math.max(1, result.totalPages);
  const page = Math.min(Math.max(1, result.page), totalPages);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-cobalt">
            {mine ? 'Góc học tập' : 'Thư viện cộng đồng'}
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-semibold text-ink sm:text-4xl">
            {mine ? 'Bài của tôi' : 'Thư viện đề & lời giải'}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            {mine
              ? 'Tất cả bài bạn đã đăng — kể cả bài đang chờ duyệt, bị ẩn, bị từ chối hoặc để riêng tư.'
              : 'Tìm kiếm không dấu theo tiêu đề và nội dung, lọc theo môn, chương, loại đề, học kỳ, năm học và độ khó.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine ? (
            <Link href="/posts" className={buttonClass('secondary', 'md')}>
              <BookOpen className="h-4 w-4" /> Xem thư viện chung
            </Link>
          ) : user ? (
            <Link href="/posts?scope=mine" className={buttonClass('secondary', 'md')}>
              Bài của tôi
            </Link>
          ) : null}
          {user ? (
            <Link href="/submit" className={buttonClass('primary', 'md')}>
              <Plus className="h-4 w-4" /> Đăng bài
            </Link>
          ) : null}
        </div>
      </div>

      <FilterForm
        className="mt-7"
        basePath="/posts"
        current={current}
        subjects={subjects}
        chapters={chapters}
        tags={tags.map((t) => ({ slug: t.slug, name: t.name }))}
        hidden={mine ? { scope: 'mine' } : undefined}
      />

      <div className="mt-7 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-soft">
          {result.total > 0 ? (
            <>
              Tìm thấy <span className="font-bold text-ink">{result.total}</span> bài đăng
              {current.q ? (
                <>
                  {' '}
                  cho từ khóa <span className="font-semibold text-cobalt">“{current.q}”</span>
                </>
              ) : null}
            </>
          ) : (
            'Không có kết quả phù hợp'
          )}
        </p>
        {current.tag ? (
          <span className="rounded-full bg-coral-soft px-3 py-1 text-xs font-semibold text-[#b8462b]">#{current.tag}</span>
        ) : null}
      </div>

      {result.items.length === 0 ? (
        <EmptyState
          className="mt-6"
          icon={SearchX}
          title="Chưa tìm thấy bài đăng nào"
          description="Thử bỏ bớt bộ lọc, đổi từ khóa (bạn có thể gõ không dấu) hoặc chia sẻ tài liệu đầu tiên cho chủ đề này."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link href={mine ? '/posts?scope=mine' : '/posts'} className={buttonClass('secondary', 'md')}>
                Xóa bộ lọc
              </Link>
              {user ? (
                <Link href="/submit" className={buttonClass('primary', 'md')}>
                  <Plus className="h-4 w-4" /> Đăng bài mới
                </Link>
              ) : null}
            </div>
          }
        />
      ) : (
        <>
          <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {result.items.map((post) => (
              <PostCard key={post.id} post={post} showStatus={mine} />
            ))}
          </div>
          <Pagination
            className="mt-9"
            page={page}
            totalPages={totalPages}
            total={result.total}
            pageSize={result.pageSize}
            hrefForPage={(p) => hrefWith('/posts', sp, { page: p > 1 ? p : undefined })}
          />
        </>
      )}
    </div>
  );
}
