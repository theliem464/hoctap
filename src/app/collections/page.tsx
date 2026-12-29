import Link from 'next/link';
import { BookMarked } from 'lucide-react';
import { requireUser } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { listCollections } from '@/lib/services/collections';
import { listCollectionPosts } from '@/lib/services/posts';
import { uuidSchema } from '@/lib/validation';
import { CollectionsView, type CollectionPostItem } from '@/components/collections/CollectionsView';
import { buttonClass } from '@/components/ui/styles';
import type { StudyStatus } from '@/lib/types';

export const metadata = { title: 'Bộ sưu tập của tôi' };

type SearchParams = Record<string, string | string[] | undefined>;

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser('/collections');
  const sp = await searchParams;
  const rawC = Array.isArray(sp.c) ? sp.c[0] : sp.c;
  const requested = rawC && uuidSchema.safeParse(rawC).success ? rawC : null;

  const db = await getDb();
  const collections = await listCollections(db, user.id);
  const selectedId = collections.find((c) => c.id === requested)?.id ?? collections[0]?.id ?? null;

  let items: CollectionPostItem[] = [];
  if (selectedId) {
    const posts = await listCollectionPosts(db, user, selectedId, 60);
    const ids = posts.map((p) => p.id);
    const statusMap = new Map<string, StudyStatus>();
    if (ids.length > 0) {
      const rows = await db.query<{ postId: string; status: StudyStatus }>(
        `SELECT post_id AS "postId", status FROM user_post_status WHERE user_id = $1 AND post_id = ANY($2::uuid[])`,
        [user.id, ids],
      );
      for (const row of rows) statusMap.set(row.postId, row.status);
    }
    items = posts.map((post) => ({ post, status: statusMap.get(post.id) ?? null }));
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-coral">Góc ôn tập cá nhân</p>
          <h1 className="mt-1.5 flex items-center gap-2.5 font-display text-3xl font-semibold text-ink sm:text-4xl">
            <BookMarked className="h-7 w-7 text-coral" /> Bộ sưu tập của tôi
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
            Lưu đề thi, lời giải hay vào từng bộ sưu tập theo mục tiêu ôn tập và theo dõi tiến độ Chưa làm → Đang làm → Đã xong → Cần xem lại.
          </p>
        </div>
        <Link href="/posts" className={buttonClass('secondary', 'md')}>
          Khám phá thêm bài đăng
        </Link>
      </div>

      <CollectionsView key={selectedId ?? 'none'} collections={collections} selectedId={selectedId} items={items} />
    </div>
  );
}
