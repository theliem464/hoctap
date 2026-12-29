import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type { CollectionSummary, SessionUser, StudyStatus } from '../types';
import { err } from '../errors';
import type { CollectionCreateInput, CollectionUpdateInput } from '../validation';
import { iso, num } from './shared';
import { getPostForViewer } from './posts';

export const DEFAULT_COLLECTION_NAME = 'Ôn tập của tôi';
export const DEFAULT_COLLECTION_COLOR = '#2457d6';

interface CollectionRow extends Record<string, unknown> {
  id: string;
  name: string;
  description: string;
  color: string;
  isDefault: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
  postCount?: number | string;
  doneCount?: number | string;
  hasPost?: boolean;
  previewTitles?: unknown;
}

function mapCollection(row: CollectionRow): CollectionSummary {
  const preview = Array.isArray(row.previewTitles)
    ? row.previewTitles.filter((t): t is string => typeof t === 'string')
    : [];
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    color: row.color,
    isDefault: Boolean(row.isDefault),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    postCount: num(row.postCount),
    doneCount: num(row.doneCount),
    hasPost: row.hasPost === undefined ? undefined : Boolean(row.hasPost),
    previewTitles: preview,
  };
}

/** Đảm bảo user có bộ sưu tập mặc định; trả về id của nó. */
export async function ensureDefaultCollection(db: DbClient, userId: string): Promise<string> {
  const existing = await db.query<{ id: string }>(
    'SELECT id FROM collections WHERE user_id = $1 AND is_default = true LIMIT 1',
    [userId],
  );
  if (existing[0]) return existing[0].id;

  let name = DEFAULT_COLLECTION_NAME;
  const clash = await db.query<{ id: string }>(
    'SELECT id FROM collections WHERE user_id = $1 AND lower(name) = lower($2) LIMIT 1',
    [userId, name],
  );
  if (clash[0]) name = `${DEFAULT_COLLECTION_NAME} (mặc định)`;
  const id = randomUUID();
  await db.query(
    `INSERT INTO collections (id, user_id, name, description, color, is_default)
     VALUES ($1, $2, $3, $4, $5, true)`,
    [id, userId, name, 'Nơi lưu những bài bạn muốn ôn tập thường xuyên.', DEFAULT_COLLECTION_COLOR],
  );
  return id;
}

export async function listCollections(
  db: DbClient,
  userId: string,
  postId?: string | null,
): Promise<CollectionSummary[]> {
  const params: unknown[] = [userId];
  let hasPostExpr = 'NULL::boolean';
  if (postId) {
    params.push(postId);
    hasPostExpr = `EXISTS (SELECT 1 FROM bookmarks b2 WHERE b2.collection_id = c.id AND b2.post_id = $2)`;
  }
  const rows = await db.query<CollectionRow>(
    `SELECT c.id, c.name, c.description, c.color, c.is_default AS "isDefault",
            c.created_at AS "createdAt", c.updated_at AS "updatedAt",
            (SELECT count(*)::int FROM bookmarks b JOIN posts p ON p.id = b.post_id
              WHERE b.collection_id = c.id AND (p.status = 'published' OR p.author_id = c.user_id)) AS "postCount",
            (SELECT count(*)::int FROM bookmarks b
               JOIN posts p ON p.id = b.post_id
               JOIN user_post_status ups ON ups.post_id = b.post_id AND ups.user_id = c.user_id
              WHERE b.collection_id = c.id AND ups.status = 'done'
                AND (p.status = 'published' OR p.author_id = c.user_id)) AS "doneCount",
            ${hasPostExpr} AS "hasPost",
            ARRAY(
              SELECT p.title FROM bookmarks b3 JOIN posts p ON p.id = b3.post_id
               WHERE b3.collection_id = c.id AND (p.status = 'published' OR p.author_id = c.user_id)
               ORDER BY b3.created_at DESC LIMIT 3
            ) AS "previewTitles"
       FROM collections c
      WHERE c.user_id = $1
      ORDER BY c.is_default DESC, c.created_at ASC`,
    params,
  );
  return rows.map(mapCollection);
}

async function loadCollectionRow(db: DbClient, collectionId: string): Promise<CollectionRow | null> {
  const rows = await db.query<CollectionRow>(
    `SELECT id, user_id AS "userId", name, description, color, is_default AS "isDefault",
            created_at AS "createdAt", updated_at AS "updatedAt"
       FROM collections WHERE id = $1`,
    [collectionId],
  );
  return rows[0] ?? null;
}

export async function getCollectionForUser(
  db: DbClient,
  collectionId: string,
  userId: string,
): Promise<{ id: string; name: string; description: string; color: string; isDefault: boolean }> {
  const row = await loadCollectionRow(db, collectionId);
  if (!row || row['userId'] !== userId) throw err.notFound('Không tìm thấy bộ sưu tập.');
  return { id: row.id, name: row.name, description: row.description, color: row.color, isDefault: Boolean(row.isDefault) };
}

export async function createCollection(
  db: DbClient,
  userId: string,
  input: CollectionCreateInput,
): Promise<{ collection: CollectionSummary }> {
  const clash = await db.query(
    'SELECT 1 AS ok FROM collections WHERE user_id = $1 AND lower(name) = lower($2) LIMIT 1',
    [userId, input.name],
  );
  if (clash[0]) throw err.conflict('DUPLICATE', 'Bạn đã có bộ sưu tập cùng tên.');

  const id = randomUUID();
  await db.query(
    `INSERT INTO collections (id, user_id, name, description, color) VALUES ($1, $2, $3, $4, $5)`,
    [id, userId, input.name, input.description ?? '', input.color || DEFAULT_COLLECTION_COLOR],
  );
  const collections = await listCollections(db, userId);
  const collection = collections.find((c) => c.id === id);
  if (!collection) throw err.internal();
  return { collection };
}

export async function updateCollection(
  db: DbClient,
  collectionId: string,
  user: SessionUser,
  input: CollectionUpdateInput,
): Promise<{ collection: CollectionSummary }> {
  const row = await loadCollectionRow(db, collectionId);
  if (!row) throw err.notFound('Không tìm thấy bộ sưu tập.');
  if (row['userId'] !== user.id) throw err.forbidden('Chỉ chủ bộ sưu tập mới được chỉnh sửa.');

  if (input.name !== undefined && input.name.toLowerCase() !== row.name.toLowerCase()) {
    const clash = await db.query(
      'SELECT 1 AS ok FROM collections WHERE user_id = $1 AND lower(name) = lower($2) AND id <> $3 LIMIT 1',
      [user.id, input.name, collectionId],
    );
    if (clash[0]) throw err.conflict('DUPLICATE', 'Bạn đã có bộ sưu tập cùng tên.');
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (column: string, value: unknown): void => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (input.name !== undefined) set('name', input.name);
  if (input.description !== undefined) set('description', input.description);
  if (input.color !== undefined) set('color', input.color);
  set('updated_at', new Date().toISOString());
  params.push(collectionId);
  await db.query(`UPDATE collections SET ${sets.join(', ')} WHERE id = $${params.length}`, params);

  const collections = await listCollections(db, user.id);
  const collection = collections.find((c) => c.id === collectionId);
  if (!collection) throw err.internal();
  return { collection };
}

export async function deleteCollection(db: DbClient, collectionId: string, user: SessionUser): Promise<{ ok: true }> {
  const row = await loadCollectionRow(db, collectionId);
  if (!row) throw err.notFound('Không tìm thấy bộ sưu tập.');
  if (row['userId'] !== user.id) throw err.forbidden('Chỉ chủ bộ sưu tập mới được xóa.');
  if (row.isDefault) {
    throw err.conflict('DEFAULT_COLLECTION', 'Không thể xóa bộ sưu tập mặc định "Ôn tập của tôi".');
  }
  await db.query('DELETE FROM collections WHERE id = $1', [collectionId]);
  return { ok: true };
}

export interface BookmarkResult {
  bookmark: { id: string; postId: string; collectionId: string; createdAt: string };
}

export async function addBookmark(
  db: DbClient,
  user: SessionUser,
  input: { postId: string; collectionId: string },
): Promise<BookmarkResult> {
  const collection = await loadCollectionRow(db, input.collectionId);
  if (!collection || collection['userId'] !== user.id) throw err.notFound('Không tìm thấy bộ sưu tập.');
  await getPostForViewer(db, input.postId, user);

  await db.query(
    `INSERT INTO bookmarks (id, user_id, post_id, collection_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (collection_id, post_id) DO NOTHING`,
    [randomUUID(), user.id, input.postId, input.collectionId],
  );
  const rows = await db.query<{ id: string; postId: string; collectionId: string; createdAt: string | Date }>(
    `SELECT id, post_id AS "postId", collection_id AS "collectionId", created_at AS "createdAt"
       FROM bookmarks WHERE collection_id = $1 AND post_id = $2`,
    [input.collectionId, input.postId],
  );
  const row = rows[0];
  if (!row) throw err.internal();
  return { bookmark: { id: row.id, postId: row.postId, collectionId: row.collectionId, createdAt: iso(row.createdAt) } };
}

export async function removeBookmark(
  db: DbClient,
  user: SessionUser,
  input: { postId: string; collectionId: string },
): Promise<{ ok: true }> {
  const collection = await loadCollectionRow(db, input.collectionId);
  if (!collection || collection['userId'] !== user.id) throw err.notFound('Không tìm thấy bộ sưu tập.');
  await db.query('DELETE FROM bookmarks WHERE user_id = $1 AND post_id = $2 AND collection_id = $3', [
    user.id,
    input.postId,
    input.collectionId,
  ]);
  return { ok: true };
}

export async function setStudyStatus(
  db: DbClient,
  postId: string,
  user: SessionUser,
  status: StudyStatus,
): Promise<{ status: StudyStatus; updatedAt: string }> {
  await getPostForViewer(db, postId, user);
  const rows = await db.query<{ updatedAt: string | Date }>(
    `INSERT INTO user_post_status (user_id, post_id, status, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (user_id, post_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now()
     RETURNING updated_at AS "updatedAt"`,
    [user.id, postId, status],
  );
  return { status, updatedAt: iso(rows[0]?.updatedAt ?? new Date()) };
}
