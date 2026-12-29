import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type {
  Attachment,
  ContentStatus,
  ExamType,
  GroupRef,
  Paginated,
  PostDetail,
  PostFilters,
  PostSummary,
  PostType,
  SessionUser,
  StudyStatus,
  Tag,
  VersionEntry,
  Visibility,
} from '../types';
import { err } from '../errors';
import { DEFAULT_PAGE_SIZE, MAX_ATTACHMENTS, TRUSTED_PUBLISHED_THRESHOLD } from '../constants';
import { makeExcerpt } from '../format';
import { slugify } from '../slug';
import { canEditPost, canViewPost, isModerator } from '../auth/rbac';
import type { PostCreateInput, PostUpdateInput } from '../validation';
import { asRole, iso, isoOrNull, num, parseMetadata } from './shared';
import { attachUploads, fetchAttachments, syncAttachments } from './uploads';

// ---------------------------------------------------------------------------
// Row types & mappers
// ---------------------------------------------------------------------------
export type PostAccessRow = {
  id: string;
  author_id: string;
  title: string;
  status: ContentStatus;
  visibility: Visibility;
  group_id: string | null;
  type: PostType;
  subject_id: string;
  chapter_id: string | null;
  exam_type: ExamType | null;
  difficulty: number;
  semester: number | null;
  school_year: string | null;
  is_pinned: boolean;
  solution_count: number;
};

interface PostJoinedRow extends Record<string, unknown> {
  id: string;
  title: string;
  bodyMd: string;
  type: PostType;
  visibility: Visibility;
  status: ContentStatus;
  examType: ExamType | null;
  difficulty: number;
  semester: number | null;
  schoolYear: string | null;
  isPinned: boolean;
  solutionCount: number;
  viewCount: number;
  createdAt: string | Date;
  updatedAt: string | Date;
  publishedAt: string | Date | null;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorReputation: number;
  subjectId: string;
  subjectName: string;
  subjectSlug: string;
  subjectColor: string;
  subjectIcon: string;
  chapterId: string | null;
  chapterName: string | null;
  chapterSlug: string | null;
  groupId: string | null;
  groupName: string | null;
  attachmentCount: number | string;
}

export function mapPostSummary(row: PostJoinedRow, tags: Tag[]): PostSummary {
  return {
    id: row.id,
    title: row.title,
    excerpt: makeExcerpt(row.bodyMd, 190),
    type: row.type,
    visibility: row.visibility,
    status: row.status,
    examType: row.examType,
    difficulty: num(row.difficulty, 2),
    semester: row.semester === null || row.semester === undefined ? null : num(row.semester),
    schoolYear: row.schoolYear,
    isPinned: Boolean(row.isPinned),
    solutionCount: num(row.solutionCount),
    viewCount: num(row.viewCount),
    attachmentCount: num(row.attachmentCount),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    publishedAt: isoOrNull(row.publishedAt),
    author: {
      id: row.authorId,
      displayName: row.authorName,
      role: asRole(row.authorRole),
      reputation: num(row.authorReputation),
    },
    subject: {
      id: row.subjectId,
      name: row.subjectName,
      slug: row.subjectSlug,
      color: row.subjectColor,
      icon: row.subjectIcon,
    },
    chapter: row.chapterId
      ? { id: row.chapterId, name: row.chapterName ?? '', slug: row.chapterSlug ?? '' }
      : null,
    group: row.groupId ? ({ id: row.groupId, name: row.groupName ?? '' } satisfies GroupRef) : null,
    tags,
  };
}

async function fetchTagsForPosts(db: DbClient, postIds: string[]): Promise<Map<string, Tag[]>> {
  const map = new Map<string, Tag[]>();
  if (postIds.length === 0) return map;
  const rows = await db.query<{ postId: string; id: string; name: string; slug: string }>(
    `SELECT pt.post_id AS "postId", t.id, t.name, t.slug
       FROM post_tags pt JOIN tags t ON t.id = pt.tag_id
      WHERE pt.post_id = ANY($1::uuid[])
      ORDER BY t.name ASC`,
    [postIds],
  );
  for (const row of rows) {
    const list = map.get(row.postId) ?? [];
    list.push({ id: row.id, name: row.name, slug: row.slug });
    map.set(row.postId, list);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Access helpers
// ---------------------------------------------------------------------------
export async function loadPostForAccess(db: DbClient, postId: string): Promise<PostAccessRow | null> {
  const rows = await db.query<PostAccessRow>(
    `SELECT id, author_id, title, status, visibility, group_id, type, subject_id, chapter_id,
            exam_type, difficulty, semester, school_year, is_pinned, solution_count
       FROM posts WHERE id = $1`,
    [postId],
  );
  return rows[0] ?? null;
}

export async function isGroupMember(db: DbClient, groupId: string | null, userId: string | null | undefined): Promise<boolean> {
  if (!groupId || !userId) return false;
  const rows = await db.query('SELECT 1 AS ok FROM group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1', [
    groupId,
    userId,
  ]);
  return rows.length > 0;
}

/** Trả row bài đăng nếu người xem được phép xem; nếu không ném NOT_FOUND (tránh dò ID). */
export async function getPostForViewer(
  db: DbClient,
  postId: string,
  viewer: Pick<SessionUser, 'id' | 'role'> | null,
): Promise<PostAccessRow> {
  const post = await loadPostForAccess(db, postId);
  if (!post) throw err.notFound();
  const isMember = post.visibility === 'group' ? await isGroupMember(db, post.group_id, viewer?.id) : false;
  if (!canViewPost(post, viewer, isMember)) throw err.notFound();
  return post;
}

async function canViewJoinedPost(db: DbClient, row: PostJoinedRow, viewer: Pick<SessionUser, 'id' | 'role'> | null): Promise<boolean> {
  let isMember = false;
  if (viewer && row.groupId) {
    isMember = await isGroupMember(db, row.groupId, viewer.id);
  }
  return canViewPost(
    {
      author_id: row.authorId,
      visibility: row.visibility,
      group_id: row.groupId,
      status: row.status,
    },
    viewer,
    isMember,
  );
}

// ---------------------------------------------------------------------------
// List / search / filter
// ---------------------------------------------------------------------------
interface InternalPostFilters extends PostFilters {
  /** Nội bộ: lọc theo bộ sưu tập của viewer (dùng cho trang /collections). */
  collectionId?: string;
  /** Nội bộ: hàng chờ kiểm duyệt. */
  moderation?: 'pending';
  /** Nội bộ: chỉ bài của chính viewer (mọi trạng thái). */
  mine?: boolean;
}

export async function listPosts(
  db: DbClient,
  filters: InternalPostFilters,
  viewer: Pick<SessionUser, 'id' | 'role'> | null,
): Promise<Paginated<PostSummary>> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(24, Math.max(1, filters.pageSize ?? DEFAULT_PAGE_SIZE));
  const params: unknown[] = [];
  const ph = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  const conditions: string[] = [];
  let rankExpr = '0::real';

  if (filters.moderation === 'pending') {
    conditions.push(`p.status = 'pending'`);
  } else if (filters.mine) {
    if (!viewer) return { items: [], total: 0, page, pageSize, totalPages: 1 };
    conditions.push(`p.author_id = ${ph(viewer.id)}`);
  } else {
    conditions.push(`p.status = 'published'`);
    if (viewer) {
      const vp = ph(viewer.id);
      const vis = [
        `p.visibility = 'public'`,
        `p.author_id = ${vp}`,
        `(p.visibility = 'group' AND EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = p.group_id AND gm.user_id = ${vp}))`,
      ];
      if (isModerator(viewer)) vis.push(`p.visibility = 'group'`);
      conditions.push(`(${vis.join(' OR ')})`);
    } else {
      conditions.push(`p.visibility = 'public'`);
    }
  }

  if (filters.subjectId) conditions.push(`p.subject_id = ${ph(filters.subjectId)}`);
  if (filters.chapterId) conditions.push(`p.chapter_id = ${ph(filters.chapterId)}`);
  if (filters.type === 'solutions') {
    conditions.push(`p.solution_count > 0`);
  } else if (filters.type) {
    conditions.push(`p.type = ${ph(filters.type)}`);
  }
  if (filters.examType) conditions.push(`p.exam_type = ${ph(filters.examType)}`);
  if (filters.difficulty) conditions.push(`p.difficulty = ${ph(filters.difficulty)}`);
  if (filters.semester) conditions.push(`p.semester = ${ph(filters.semester)}`);
  if (filters.year) conditions.push(`p.school_year = ${ph(filters.year)}`);
  if (filters.tag) {
    conditions.push(
      `EXISTS (SELECT 1 FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.post_id = p.id AND t.slug = ${ph(filters.tag)})`,
    );
  }
  if (filters.collectionId) {
    if (!viewer) return { items: [], total: 0, page, pageSize, totalPages: 1 };
    conditions.push(
      `EXISTS (SELECT 1 FROM bookmarks bm WHERE bm.post_id = p.id AND bm.collection_id = ${ph(filters.collectionId)} AND bm.user_id = ${ph(viewer.id)})`,
    );
  }

  const q = filters.q?.trim();
  if (q) {
    const qp = ph(q);
    rankExpr = `ts_rank_cd(p.search_vector, websearch_to_tsquery('simple', immutable_unaccent(${qp})))`;
    conditions.push(`(
      p.search_vector @@ websearch_to_tsquery('simple', immutable_unaccent(${qp}))
      OR EXISTS (
        SELECT 1 FROM post_tags pt2 JOIN tags t2 ON t2.id = pt2.tag_id
         WHERE pt2.post_id = p.id AND immutable_unaccent(t2.name) ILIKE '%' || immutable_unaccent(${qp}) || '%'
      )
    )`);
  }

  const whereSql = `WHERE ${conditions.join(' AND ')}`;

  let orderSql: string;
  switch (filters.sort) {
    case 'popular':
      orderSql = `"totalVotes" DESC, p.solution_count DESC, p.created_at DESC`;
      break;
    case 'votes':
      orderSql = `"totalVotes" DESC, p.created_at DESC`;
      break;
    case 'difficulty':
      orderSql = `p.difficulty DESC, COALESCE(p.published_at, p.created_at) DESC`;
      break;
    case 'relevant':
      orderSql = q
        ? `"rank" DESC, p.is_pinned DESC, COALESCE(p.published_at, p.created_at) DESC`
        : `p.is_pinned DESC, COALESCE(p.published_at, p.created_at) DESC`;
      break;
    default:
      orderSql = `p.is_pinned DESC, COALESCE(p.published_at, p.created_at) DESC, p.created_at DESC`;
  }
  if (filters.moderation === 'pending') {
    orderSql = `p.created_at ASC`;
  }

  const countRows = await db.query<{ total: number | string }>(
    `SELECT count(*)::int AS total FROM posts p ${whereSql}`,
    params,
  );
  const total = num(countRows[0]?.total);

  const dataParams = [...params, pageSize, (page - 1) * pageSize];
  const limitPh = `$${params.length + 1}`;
  const offsetPh = `$${params.length + 2}`;
  const rows = await db.query<PostJoinedRow>(
    `SELECT p.id, p.title, p.body_md AS "bodyMd", p.type, p.visibility, p.status,
            p.exam_type AS "examType", p.difficulty, p.semester, p.school_year AS "schoolYear",
            p.is_pinned AS "isPinned", p.solution_count AS "solutionCount", p.view_count AS "viewCount",
            p.created_at AS "createdAt", p.updated_at AS "updatedAt", p.published_at AS "publishedAt",
            u.id AS "authorId", u.display_name AS "authorName", u.role AS "authorRole", u.reputation AS "authorReputation",
            s.id AS "subjectId", s.name AS "subjectName", s.slug AS "subjectSlug",
            s.color AS "subjectColor", s.icon AS "subjectIcon",
            ch.id AS "chapterId", ch.name AS "chapterName", ch.slug AS "chapterSlug",
            g.id AS "groupId", g.name AS "groupName",
            (SELECT count(*)::int FROM attachments a WHERE a.post_id = p.id AND a.status = 'attached') AS "attachmentCount",
            ${rankExpr} AS "rank",
            (SELECT COALESCE(sum(sol.vote_count), 0)::int FROM solutions sol WHERE sol.post_id = p.id AND sol.status = 'published') AS "totalVotes"
       FROM posts p
       JOIN users u ON u.id = p.author_id
       JOIN subjects s ON s.id = p.subject_id
       LEFT JOIN chapters ch ON ch.id = p.chapter_id
       LEFT JOIN groups g ON g.id = p.group_id
       ${whereSql}
      ORDER BY ${orderSql}
      LIMIT ${limitPh} OFFSET ${offsetPh}`,
    dataParams,
  );

  const tagsMap = await fetchTagsForPosts(db, rows.map((r) => r.id));
  const items = rows.map((row) => mapPostSummary(row, tagsMap.get(row.id) ?? []));
  return { items, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Danh sách bài của chính viewer (mọi trạng thái, kể cả chờ duyệt / bị ẩn). */
export async function listMyPosts(
  db: DbClient,
  viewer: Pick<SessionUser, 'id' | 'role'>,
  pageSize = 6,
): Promise<PostSummary[]> {
  const result = await listPosts(db, { mine: true, pageSize, page: 1, sort: 'newest' } as InternalPostFilters, viewer);
  return result.items;
}

export async function listPendingPostsForModeration(db: DbClient): Promise<PostSummary[]> {
  const result = await listPosts(db, { moderation: 'pending', pageSize: 24, page: 1 }, null);
  return result.items;
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------
const DETAIL_SELECT = `
  SELECT p.id, p.title, p.body_md AS "bodyMd", p.type, p.visibility, p.status,
         p.author_id AS "authorIdRaw", p.exam_type AS "examType", p.difficulty, p.semester,
         p.school_year AS "schoolYear", p.is_pinned AS "isPinned", p.solution_count AS "solutionCount",
         p.view_count AS "viewCount", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
         p.published_at AS "publishedAt",
         u.id AS "authorId", u.display_name AS "authorName", u.role AS "authorRole", u.email AS "authorEmail",
         u.reputation AS "authorReputation",
         s.id AS "subjectId", s.name AS "subjectName", s.slug AS "subjectSlug",
         s.color AS "subjectColor", s.icon AS "subjectIcon",
         ch.id AS "chapterId", ch.name AS "chapterName", ch.slug AS "chapterSlug",
         g.id AS "groupId", g.name AS "groupName",
         (SELECT count(*)::int FROM attachments a WHERE a.post_id = p.id AND a.status = 'attached') AS "attachmentCount",
         (SELECT count(*)::int FROM post_versions v WHERE v.post_id = p.id) AS "versionsCount"
    FROM posts p
    JOIN users u ON u.id = p.author_id
    JOIN subjects s ON s.id = p.subject_id
    LEFT JOIN chapters ch ON ch.id = p.chapter_id
    LEFT JOIN groups g ON g.id = p.group_id
   WHERE p.id = $1`;

interface PostDetailRow extends PostJoinedRow {
  authorIdRaw: string;
  authorEmail: string;
  versionsCount: number | string;
}

export async function getPostDetail(
  db: DbClient,
  postId: string,
  viewer: Pick<SessionUser, 'id' | 'role'> | null,
): Promise<PostDetail | null> {
  const rows = await db.query<PostDetailRow>(DETAIL_SELECT, [postId]);
  const row = rows[0];
  if (!row) return null;
  if (!(await canViewJoinedPost(db, row, viewer))) return null;

  const tagsMap = await fetchTagsForPosts(db, [postId]);
  const attachmentsMap = await fetchAttachments(db, 'post', [postId]);
  const summary = mapPostSummary(row, tagsMap.get(postId) ?? []);

  let viewerStudyStatus: StudyStatus | null = null;
  let viewerBookmarked = false;
  if (viewer) {
    const [statusRow] = await db.query<{ status: StudyStatus }>(
      'SELECT status FROM user_post_status WHERE user_id = $1 AND post_id = $2',
      [viewer.id, postId],
    );
    viewerStudyStatus = statusRow?.status ?? null;
    const bookmarkRows = await db.query('SELECT 1 AS ok FROM bookmarks WHERE user_id = $1 AND post_id = $2 LIMIT 1', [
      viewer.id,
      postId,
    ]);
    viewerBookmarked = bookmarkRows.length > 0;
  }

  return {
    ...summary,
    author: { ...summary.author, email: row.authorEmail },
    bodyMd: row.bodyMd,
    attachments: attachmentsMap.get(postId) ?? [],
    versionsCount: num(row.versionsCount, 1),
    viewerStudyStatus,
    viewerBookmarked,
  };
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------
async function resolveTagIds(tx: DbClient, names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    const slug = slugify(name, 60);
    const existing = await tx.query<{ id: string }>('SELECT id FROM tags WHERE slug = $1', [slug]);
    if (existing[0]) {
      ids.push(existing[0].id);
      continue;
    }
    const id = randomUUID();
    await tx.query('INSERT INTO tags (id, name, slug) VALUES ($1, $2, $3) ON CONFLICT (slug) DO NOTHING', [id, name, slug]);
    const again = await tx.query<{ id: string }>('SELECT id FROM tags WHERE slug = $1', [slug]);
    if (again[0]) ids.push(again[0].id);
  }
  return ids;
}

async function syncPostTags(tx: DbClient, postId: string, names: string[]): Promise<void> {
  await tx.query('DELETE FROM post_tags WHERE post_id = $1', [postId]);
  const tagIds = await resolveTagIds(tx, names);
  for (const tagId of [...new Set(tagIds)]) {
    await tx.query('INSERT INTO post_tags (post_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [postId, tagId]);
  }
}

async function validateChapter(tx: DbClient, subjectId: string, chapterId: string | null): Promise<void> {
  const [subject] = await tx.query('SELECT 1 AS ok FROM subjects WHERE id = $1', [subjectId]);
  if (!subject) {
    throw err.validation([{ path: 'subjectId', message: 'Môn học không tồn tại.' }]);
  }
  if (chapterId) {
    const rows = await tx.query<{ subjectId: string }>('SELECT subject_id AS "subjectId" FROM chapters WHERE id = $1', [
      chapterId,
    ]);
    if (!rows[0] || rows[0].subjectId !== subjectId) {
      throw err.validation([{ path: 'chapterId', message: 'Chương không thuộc môn học đã chọn.' }]);
    }
  }
}

// ---------------------------------------------------------------------------
// Create / update
// ---------------------------------------------------------------------------
export interface CreatePostResult {
  post: { id: string; status: ContentStatus; visibility: Visibility; pending: boolean };
}

export async function createPost(db: Db, user: SessionUser, input: PostCreateInput): Promise<CreatePostResult> {
  const visibility = input.visibility;
  const groupId = visibility === 'group' ? input.groupId : null;
  if (visibility === 'group') {
    if (!groupId || !(await isGroupMember(db, groupId, user.id))) {
      throw err.forbidden('Bạn không phải là thành viên của nhóm này.');
    }
  }

  // Bài riêng tư không cần duyệt (chỉ chủ bài xem). Bài công khai/nhóm của user mới -> pending.
  const privileged = isModerator(user);
  let status: ContentStatus = 'published';
  if (!privileged && visibility !== 'private') {
    // Chỉ tính bài cộng đồng đã duyệt (công khai/nhóm); bài riêng tư không được tính để tránh "lách" ngưỡng tin cậy.
    const [countRow] = await db.query<{ count: number | string }>(
      `SELECT count(*)::int AS count FROM posts
        WHERE author_id = $1 AND status = 'published' AND visibility <> 'private'`,
      [user.id],
    );
    status = num(countRow?.count) >= TRUSTED_PUBLISHED_THRESHOLD ? 'published' : 'pending';
  }

  const postId = randomUUID();
  const publishedAt = status === 'published' ? new Date().toISOString() : null;

  await db.tx(async (tx) => {
    await validateChapter(tx, input.subjectId, input.chapterId ?? null);

    await tx.query(
      `INSERT INTO posts (id, author_id, subject_id, chapter_id, title, body_md, type, visibility, group_id,
                          status, exam_type, difficulty, semester, school_year, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        postId,
        user.id,
        input.subjectId,
        input.chapterId ?? null,
        input.title,
        input.bodyMd,
        input.type,
        visibility,
        groupId,
        status,
        input.examType ?? null,
        input.difficulty,
        input.semester ?? null,
        input.schoolYear ?? null,
        publishedAt,
      ],
    );

    await tx.query(
      `INSERT INTO post_versions (id, post_id, version, title, body_md, metadata, editor_id)
       VALUES ($1, $2, 1, $3, $4, $5, $6)`,
      [
        randomUUID(),
        postId,
        input.title,
        input.bodyMd,
        JSON.stringify({
          note: 'Khởi tạo bài đăng',
          visibility,
          examType: input.examType ?? null,
          difficulty: input.difficulty,
          semester: input.semester ?? null,
          schoolYear: input.schoolYear ?? null,
        }),
        user.id,
      ],
    );

    if (input.tagNames.length > 0) await syncPostTags(tx, postId, input.tagNames);
    await attachUploads(tx, {
      ids: input.attachmentIds,
      userId: user.id,
      targetType: 'post',
      targetId: postId,
      max: MAX_ATTACHMENTS.post,
    });
  });

  return { post: { id: postId, status, visibility, pending: status === 'pending' } };
}

export async function updatePost(
  db: Db,
  postId: string,
  user: SessionUser,
  input: PostUpdateInput,
): Promise<{ id: string; status: ContentStatus }> {
  const access = await loadPostForAccess(db, postId);
  if (!access) throw err.notFound();
  if (!canEditPost(access, user)) throw err.forbidden('Chỉ tác giả mới được chỉnh sửa bài đăng.');

  const nextVisibility: Visibility = input.visibility ?? access.visibility;
  const nextGroupId = input.groupId !== undefined ? input.groupId : access.group_id;
  if (input.visibility !== undefined || input.groupId !== undefined) {
    if (nextVisibility === 'group') {
      if (!nextGroupId || !(await isGroupMember(db, nextGroupId, user.id))) {
        throw err.validation([{ path: 'groupId', message: 'Vui lòng chọn nhóm bạn là thành viên.' }]);
      }
    }
  }

  const nextSubjectId = input.subjectId ?? access.subject_id;
  let nextChapterId = input.chapterId !== undefined ? input.chapterId : access.chapter_id;
  if (input.subjectId !== undefined && input.chapterId === undefined) {
    nextChapterId = null;
  }

  const currentBody = await loadBodyForVersion(db, postId);
  const nextTitle = input.title ?? access.title;
  const nextBody = input.bodyMd ?? currentBody;
  const nextType = input.type ?? access.type;
  const nextExamType = input.examType !== undefined ? input.examType : access.exam_type;
  const nextDifficulty = input.difficulty ?? access.difficulty;
  const nextSemester = input.semester !== undefined ? input.semester : access.semester;
  const nextSchoolYear = input.schoolYear !== undefined ? input.schoolYear : access.school_year;

  const contentChanged = nextTitle !== access.title || nextBody !== currentBody;
  const metaChanged =
    nextType !== access.type ||
    nextExamType !== access.exam_type ||
    nextDifficulty !== access.difficulty ||
    nextSemester !== access.semester ||
    nextSchoolYear !== access.school_year ||
    nextSubjectId !== access.subject_id ||
    nextChapterId !== access.chapter_id ||
    nextVisibility !== access.visibility ||
    (nextVisibility === 'group' ? nextGroupId : null) !== access.group_id;

  let nextStatus: ContentStatus = access.status;
  if (access.status === 'rejected') nextStatus = 'pending';

  await db.tx(async (tx) => {
    if (input.subjectId !== undefined || input.chapterId !== undefined) {
      await validateChapter(tx, nextSubjectId, nextChapterId);
    }

    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if (input.title !== undefined) set('title', nextTitle);
    if (input.bodyMd !== undefined) set('body_md', nextBody);
    if (input.subjectId !== undefined) set('subject_id', nextSubjectId);
    if (input.subjectId !== undefined || input.chapterId !== undefined) set('chapter_id', nextChapterId);
    if (input.type !== undefined) set('type', nextType);
    if (input.visibility !== undefined) set('visibility', nextVisibility);
    if (input.visibility !== undefined || input.groupId !== undefined) {
      set('group_id', nextVisibility === 'group' ? nextGroupId : null);
    }
    if (input.examType !== undefined) set('exam_type', nextExamType);
    if (input.difficulty !== undefined) set('difficulty', nextDifficulty);
    if (input.semester !== undefined) set('semester', nextSemester);
    if (input.schoolYear !== undefined) set('school_year', nextSchoolYear);
    if (nextStatus !== access.status) {
      set('status', nextStatus);
      if (nextStatus === 'published') set('published_at', new Date().toISOString());
    }
    set('updated_at', new Date().toISOString());

    params.push(postId);
    await tx.query(`UPDATE posts SET ${sets.join(', ')} WHERE id = $${params.length}`, params);

    if (contentChanged || metaChanged) {
      const [maxRow] = await tx.query<{ max: number | string | null }>(
        'SELECT max(version) AS max FROM post_versions WHERE post_id = $1',
        [postId],
      );
      const nextVersion = num(maxRow?.max, 1) + 1;
      await tx.query(
        `INSERT INTO post_versions (id, post_id, version, title, body_md, metadata, editor_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          randomUUID(),
          postId,
          nextVersion,
          nextTitle,
          nextBody,
          JSON.stringify({
            note: input.editNote?.trim() || 'Cập nhật bài đăng',
            visibility: nextVisibility,
            examType: nextExamType,
            difficulty: nextDifficulty,
            semester: nextSemester,
            schoolYear: nextSchoolYear,
          }),
          user.id,
        ],
      );
    }

    if (input.tagNames !== undefined) await syncPostTags(tx, postId, input.tagNames);
    if (input.attachmentIds !== undefined) {
      await syncAttachments(tx, {
        targetType: 'post',
        targetId: postId,
        userId: user.id,
        finalIds: input.attachmentIds,
        max: MAX_ATTACHMENTS.post,
      });
    }
  });

  return { id: postId, status: nextStatus };
}

async function loadBodyForVersion(db: DbClient, postId: string): Promise<string> {
  const rows = await db.query<{ bodyMd: string }>('SELECT body_md AS "bodyMd" FROM posts WHERE id = $1', [postId]);
  return rows[0]?.bodyMd ?? '';
}

interface VersionRow extends Record<string, unknown> {
  version: number;
  title: string;
  bodyMd: string;
  metadata: unknown;
  editorName: string | null;
  createdAt: string | Date;
}

export async function getPostVersions(
  db: DbClient,
  postId: string,
  viewer: Pick<SessionUser, 'id' | 'role'> | null,
): Promise<VersionEntry[]> {
  await getPostForViewer(db, postId, viewer);
  const rows = await db.query<VersionRow>(
    `SELECT v.version, v.title, v.body_md AS "bodyMd", v.metadata, u.display_name AS "editorName",
            v.created_at AS "createdAt"
       FROM post_versions v LEFT JOIN users u ON u.id = v.editor_id
      WHERE v.post_id = $1
      ORDER BY v.version DESC`,
    [postId],
  );
  const max = rows[0]?.version ?? 0;
  return rows.map((row) => ({
    version: num(row.version),
    title: row.title,
    bodyMd: row.bodyMd,
    metadata: parseMetadata(row.metadata),
    editorName: row.editorName ?? 'Không rõ',
    createdAt: iso(row.createdAt),
    isCurrent: num(row.version) === max,
  }));
}

/** Danh sách bài trong 1 bộ sưu tập (dùng cho trang /collections). */
export async function listCollectionPosts(
  db: DbClient,
  viewer: Pick<SessionUser, 'id' | 'role'>,
  collectionId: string,
  pageSize = 50,
): Promise<PostSummary[]> {
  const result = await listPosts(db, { collectionId, pageSize, page: 1, sort: 'newest' } as InternalPostFilters, viewer);
  return result.items;
}

/** Lấy attachments của post (cho trang edit). */
export async function getPostAttachments(db: DbClient, postId: string): Promise<Attachment[]> {
  const map = await fetchAttachments(db, 'post', [postId]);
  return map.get(postId) ?? [];
}
