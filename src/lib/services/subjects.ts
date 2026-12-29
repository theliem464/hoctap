import { randomUUID } from 'node:crypto';
import type { DbClient } from '../db/types';
import type { Chapter, SessionUser, Subject, SubjectDetailData } from '../types';
import { err } from '../errors';
import { slugify } from '../slug';
import type {
  ChapterCreateInput,
  ChapterUpdateInput,
  SubjectCreateInput,
  SubjectUpdateInput,
} from '../validation';
import { num } from './shared';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SubjectRow extends Record<string, unknown> {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  icon: string;
  sortOrder: number | string;
  postCount?: number | string;
  chapterCount?: number | string;
}

interface ChapterRow extends Record<string, unknown> {
  id: string;
  subjectId: string;
  name: string;
  slug: string;
  description: string;
  position: number | string;
  postCount?: number | string;
}

function mapSubject(row: SubjectRow): Subject {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    color: row.color,
    icon: row.icon,
    sortOrder: num(row.sortOrder),
    postCount: row.postCount === undefined ? undefined : num(row.postCount),
    chapterCount: row.chapterCount === undefined ? undefined : num(row.chapterCount),
  };
}

function mapChapter(row: ChapterRow): Chapter {
  return {
    id: row.id,
    subjectId: row.subjectId,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    position: num(row.position),
    postCount: row.postCount === undefined ? undefined : num(row.postCount),
  };
}

async function uniqueSlug(db: DbClient, table: 'subjects' | 'chapters', base: string, extraWhere = '', extraParams: unknown[] = []): Promise<string> {
  const baseSlug = base || 'muc';
  for (let i = 0; i < 50; i += 1) {
    const candidate = i === 0 ? baseSlug : `${baseSlug}-${i + 1}`;
    const rows = await db.query(
      `SELECT 1 AS ok FROM ${table} WHERE slug = $1 ${extraWhere} LIMIT 1`,
      [candidate, ...extraParams],
    );
    if (rows.length === 0) return candidate;
  }
  return `${baseSlug}-${Date.now()}`;
}

export async function listSubjects(db: DbClient): Promise<Subject[]> {
  const rows = await db.query<SubjectRow>(
    `SELECT s.id, s.name, s.slug, s.description, s.color, s.icon, s.sort_order AS "sortOrder",
            (SELECT count(*)::int FROM posts p WHERE p.subject_id = s.id AND p.status = 'published') AS "postCount",
            (SELECT count(*)::int FROM chapters c WHERE c.subject_id = s.id) AS "chapterCount"
       FROM subjects s
      ORDER BY s.sort_order ASC, s.name ASC`,
  );
  return rows.map(mapSubject);
}

export async function listSubjectsWithChapters(db: DbClient): Promise<Array<Subject & { chapters: Chapter[] }>> {
  const subjects = await listSubjects(db);
  const chapters = await db.query<ChapterRow>(
    `SELECT c.id, c.subject_id AS "subjectId", c.name, c.slug, c.description, c.position,
            (SELECT count(*)::int FROM posts p WHERE p.chapter_id = c.id AND p.status = 'published') AS "postCount"
       FROM chapters c
      ORDER BY c.position ASC, c.name ASC`,
  );
  const bySubject = new Map<string, Chapter[]>();
  for (const row of chapters) {
    const list = bySubject.get(row.subjectId) ?? [];
    list.push(mapChapter(row));
    bySubject.set(row.subjectId, list);
  }
  return subjects.map((subject) => ({ ...subject, chapters: bySubject.get(subject.id) ?? [] }));
}

export async function findSubject(db: DbClient, idOrSlug: string): Promise<Subject | null> {
  const isUuid = UUID_RE.test(idOrSlug);
  const rows = await db.query<SubjectRow>(
    `SELECT s.id, s.name, s.slug, s.description, s.color, s.icon, s.sort_order AS "sortOrder",
            (SELECT count(*)::int FROM posts p WHERE p.subject_id = s.id AND p.status = 'published') AS "postCount",
            (SELECT count(*)::int FROM chapters c WHERE c.subject_id = s.id) AS "chapterCount"
       FROM subjects s
      WHERE ${isUuid ? 's.id = $1' : 's.slug = $1'}`,
    [idOrSlug],
  );
  return rows[0] ? mapSubject(rows[0]) : null;
}

export async function getSubjectDetail(db: DbClient, idOrSlug: string): Promise<SubjectDetailData | null> {
  const subject = await findSubject(db, idOrSlug);
  if (!subject) return null;
  const chapterRows = await db.query<ChapterRow>(
    `SELECT c.id, c.subject_id AS "subjectId", c.name, c.slug, c.description, c.position,
            (SELECT count(*)::int FROM posts p WHERE p.chapter_id = c.id AND p.status = 'published') AS "postCount"
       FROM chapters c
      WHERE c.subject_id = $1
      ORDER BY c.position ASC, c.name ASC`,
    [subject.id],
  );
  const [statRow] = await db.query<{ posts: number | string; solutions: number | string; contributors: number | string }>(
    `SELECT
       (SELECT count(*)::int FROM posts p WHERE p.subject_id = $1 AND p.status = 'published') AS posts,
       (SELECT count(*)::int FROM solutions sol JOIN posts p ON p.id = sol.post_id
         WHERE p.subject_id = $1 AND p.status = 'published' AND sol.status = 'published') AS solutions,
       (SELECT count(DISTINCT p.author_id)::int FROM posts p WHERE p.subject_id = $1 AND p.status = 'published') AS contributors`,
    [subject.id],
  );
  return {
    subject,
    chapters: chapterRows.map(mapChapter),
    stats: {
      posts: num(statRow?.posts),
      solutions: num(statRow?.solutions),
      contributors: num(statRow?.contributors),
    },
  };
}

export async function getChapter(db: DbClient, chapterId: string): Promise<Chapter | null> {
  const rows = await db.query<ChapterRow>(
    `SELECT id, subject_id AS "subjectId", name, slug, description, position FROM chapters WHERE id = $1`,
    [chapterId],
  );
  return rows[0] ? mapChapter(rows[0]) : null;
}

export async function createSubject(
  db: DbClient,
  admin: SessionUser,
  input: SubjectCreateInput,
): Promise<{ subject: Subject }> {
  const id = randomUUID();
  const slug = await uniqueSlug(db, 'subjects', slugify(input.name, 70));
  const [orderRow] = await db.query<{ max: number | string | null }>('SELECT max(sort_order) AS max FROM subjects');
  const sortOrder = num(orderRow?.max, 0) + 1;
  await db.query(
    `INSERT INTO subjects (id, name, slug, description, color, icon, sort_order, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, input.name, slug, input.description ?? '', input.color, input.icon || 'book', sortOrder, admin.id],
  );
  const subject = await findSubject(db, id);
  if (!subject) throw err.internal();
  return { subject };
}

export async function updateSubject(
  db: DbClient,
  subjectId: string,
  input: SubjectUpdateInput,
): Promise<{ subject: Subject }> {
  const existing = await findSubject(db, subjectId);
  if (!existing) throw err.notFound('Không tìm thấy môn học.');
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (column: string, value: unknown): void => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (input.name !== undefined) set('name', input.name);
  if (input.description !== undefined) set('description', input.description);
  if (input.color !== undefined) set('color', input.color);
  if (input.icon !== undefined) set('icon', input.icon || 'book');
  set('updated_at', new Date().toISOString());
  params.push(subjectId);
  await db.query(`UPDATE subjects SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  const subject = await findSubject(db, subjectId);
  if (!subject) throw err.internal();
  return { subject };
}

export async function deleteSubject(db: DbClient, subjectId: string): Promise<{ ok: true }> {
  const existing = await findSubject(db, subjectId);
  if (!existing) throw err.notFound('Không tìm thấy môn học.');
  const [countRow] = await db.query<{ count: number | string }>(
    'SELECT count(*)::int AS count FROM posts WHERE subject_id = $1',
    [subjectId],
  );
  if (num(countRow?.count) > 0) {
    throw err.conflict('SUBJECT_IN_USE', 'Môn học vẫn còn bài đăng (kể cả chờ duyệt/riêng tư). Hãy chuyển hoặc xóa các bài trước.');
  }
  await db.query('DELETE FROM subjects WHERE id = $1', [subjectId]);
  return { ok: true };
}

export async function createChapter(db: DbClient, input: ChapterCreateInput): Promise<{ chapter: Chapter }> {
  const subject = await findSubject(db, input.subjectId);
  if (!subject) throw err.validation([{ path: 'subjectId', message: 'Môn học không tồn tại.' }]);
  const id = randomUUID();
  const slug = await uniqueSlug(db, 'chapters', slugify(input.name, 60), 'AND subject_id = $2', [input.subjectId]);
  let position = input.position;
  if (position === undefined) {
    const [row] = await db.query<{ max: number | string | null }>(
      'SELECT max(position) AS max FROM chapters WHERE subject_id = $1',
      [input.subjectId],
    );
    position = num(row?.max, 0) + 1;
  }
  await db.query(
    `INSERT INTO chapters (id, subject_id, name, slug, description, position) VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, input.subjectId, input.name, slug, input.description ?? '', position],
  );
  const chapter = await getChapter(db, id);
  if (!chapter) throw err.internal();
  return { chapter };
}

export async function updateChapter(
  db: DbClient,
  chapterId: string,
  input: ChapterUpdateInput,
): Promise<{ chapter: Chapter }> {
  const existing = await getChapter(db, chapterId);
  if (!existing) throw err.notFound('Không tìm thấy chương.');
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (column: string, value: unknown): void => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (input.name !== undefined) set('name', input.name);
  if (input.description !== undefined) set('description', input.description);
  if (input.position !== undefined) set('position', input.position);
  if (sets.length > 0) {
    params.push(chapterId);
    await db.query(`UPDATE chapters SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  }
  const chapter = await getChapter(db, chapterId);
  if (!chapter) throw err.internal();
  return { chapter };
}

export async function deleteChapter(db: DbClient, chapterId: string): Promise<{ ok: true }> {
  const existing = await getChapter(db, chapterId);
  if (!existing) throw err.notFound('Không tìm thấy chương.');
  await db.query('DELETE FROM chapters WHERE id = $1', [chapterId]);
  return { ok: true };
}

/** Danh sách tag phổ biến (dùng cho gợi ý tìm kiếm/lọc). */
export async function listPopularTags(db: DbClient, limit = 14): Promise<Array<{ id: string; name: string; slug: string; postCount: number }>> {
  const rows = await db.query<{ id: string; name: string; slug: string; postCount: number | string }>(
    `SELECT t.id, t.name, t.slug, count(pt.post_id)::int AS "postCount"
       FROM tags t
       JOIN post_tags pt ON pt.tag_id = t.id
       JOIN posts p ON p.id = pt.post_id AND p.status = 'published'
      GROUP BY t.id
      ORDER BY "postCount" DESC, t.name ASC
      LIMIT $1`,
    [limit],
  );
  return rows.map((row) => ({ id: row.id, name: row.name, slug: row.slug, postCount: num(row.postCount) }));
}
