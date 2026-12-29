import type { DbClient } from '../db/types';
import type { DashboardStats, PostSummary, SessionUser, StudyProgress, Subject } from '../types';
import { num } from './shared';
import { listPosts, listMyPosts } from './posts';
import { listSubjects, listPopularTags } from './subjects';

export interface HomeData {
  stats: DashboardStats;
  subjects: Subject[];
  latestPosts: PostSummary[];
  popularPosts: PostSummary[];
  tags: Array<{ id: string; name: string; slug: string; postCount: number }>;
  myPosts: PostSummary[];
  progress: StudyProgress | null;
  myBookmarkCount: number;
}

export async function getDashboardStats(db: DbClient): Promise<DashboardStats> {
  const [row] = await db.query<{
    publishedPosts: number | string;
    solutions: number | string;
    subjects: number | string;
    contributors: number | string;
  }>(
    `SELECT
       (SELECT count(*)::int FROM posts WHERE status = 'published') AS "publishedPosts",
       (SELECT count(*)::int FROM solutions s JOIN posts p ON p.id = s.post_id
         WHERE s.status = 'published' AND p.status = 'published') AS solutions,
       (SELECT count(*)::int FROM subjects) AS subjects,
       (SELECT count(DISTINCT author_id)::int FROM posts WHERE status = 'published') AS contributors`,
  );
  return {
    publishedPosts: num(row?.publishedPosts),
    solutions: num(row?.solutions),
    subjects: num(row?.subjects),
    contributors: num(row?.contributors),
  };
}

export async function getStudyProgress(db: DbClient, userId: string): Promise<StudyProgress> {
  const rows = await db.query<{ status: string; count: number | string }>(
    `SELECT ups.status::text AS status, count(*)::int AS count
       FROM user_post_status ups
       JOIN posts p ON p.id = ups.post_id
      WHERE ups.user_id = $1 AND (p.status = 'published' OR p.author_id = $1)
      GROUP BY ups.status`,
    [userId],
  );
  const progress: StudyProgress = { total: 0, done: 0, doing: 0, review: 0, todo: 0 };
  for (const row of rows) {
    const count = num(row.count);
    progress.total += count;
    if (row.status === 'done' || row.status === 'doing' || row.status === 'review' || row.status === 'todo') {
      progress[row.status] = count;
    }
  }
  return progress;
}

export async function getHomeData(db: DbClient, viewer: SessionUser | null): Promise<HomeData> {
  const viewerLite = viewer ? { id: viewer.id, role: viewer.role } : null;
  const [stats, subjects, latest, popular, tags] = await Promise.all([
    getDashboardStats(db),
    listSubjects(db),
    listPosts(db, { page: 1, pageSize: 6, sort: 'newest' }, viewerLite),
    listPosts(db, { page: 1, pageSize: 4, sort: 'popular' }, viewerLite),
    listPopularTags(db, 12),
  ]);

  let myPosts: PostSummary[] = [];
  let progress: StudyProgress | null = null;
  let myBookmarkCount = 0;
  if (viewer) {
    myPosts = await listMyPosts(db, viewerLite!, 6);
    progress = await getStudyProgress(db, viewer.id);
    const [countRow] = await db.query<{ count: number | string }>(
      `SELECT count(DISTINCT b.post_id)::int AS count
         FROM bookmarks b JOIN posts p ON p.id = b.post_id
        WHERE b.user_id = $1 AND (p.status = 'published' OR p.author_id = $1)`,
      [viewer.id],
    );
    myBookmarkCount = num(countRow?.count);
  }

  return {
    stats,
    subjects,
    latestPosts: latest.items,
    popularPosts: popular.items,
    tags,
    myPosts,
    progress,
    myBookmarkCount,
  };
}
