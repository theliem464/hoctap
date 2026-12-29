import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type {
  Attachment,
  ContentStatus,
  SessionUser,
  SolutionItem,
  VersionEntry,
} from '../types';
import { AppError, err } from '../errors';
import { MAX_ATTACHMENTS } from '../constants';
import { canPinSolution, canViewPost, isModerator } from '../auth/rbac';
import type { SolutionCreateInput, SolutionUpdateInput } from '../validation';
import {
  asRole,
  createNotification,
  iso,
  isoOrNull,
  logModeration,
  notificationExists,
  num,
  parseMetadata,
} from './shared';
import { attachUploads, fetchAttachments, syncAttachments } from './uploads';
import { getPostForViewer, isGroupMember } from './posts';

interface SolutionJoinedRow extends Record<string, unknown> {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorEmail: string;
  authorReputation: number;
  title: string;
  bodyMd: string;
  status: ContentStatus;
  isPinned: boolean;
  pinnedAt: string | Date | null;
  pinnedByName: string | null;
  voteCount: number | string;
  commentCount: number | string;
  createdAt: string | Date;
  updatedAt: string | Date;
  version: number | string;
  viewerHasVoted: boolean;
}

interface SolutionRawRow extends Record<string, unknown> {
  id: string;
  postId: string;
  authorId: string;
  title: string;
  bodyMd: string;
  status: ContentStatus;
  isPinned: boolean;
  postAuthorId: string;
  postTitle: string;
  postStatus: ContentStatus;
  postVisibility: 'public' | 'group' | 'private';
  postGroupId: string | null;
}

const SOLUTION_SELECT = `
  SELECT s.id, s.post_id AS "postId", s.author_id AS "authorId",
         u.display_name AS "authorName", u.role AS "authorRole", u.email AS "authorEmail",
         u.reputation AS "authorReputation", s.title, s.body_md AS "bodyMd", s.status,
         s.is_pinned AS "isPinned", s.pinned_at AS "pinnedAt", pu.display_name AS "pinnedByName",
         s.vote_count AS "voteCount", s.comment_count AS "commentCount",
         s.created_at AS "createdAt", s.updated_at AS "updatedAt",
         (SELECT COALESCE(max(sv.version), 1) FROM solution_versions sv WHERE sv.solution_id = s.id) AS version`;

const SOLUTION_FROM = `
    FROM solutions s
    JOIN users u ON u.id = s.author_id
    LEFT JOIN users pu ON pu.id = s.pinned_by`;

function mapSolution(row: SolutionJoinedRow, attachments: Attachment[]): SolutionItem {
  return {
    id: row.id,
    postId: row.postId,
    author: {
      id: row.authorId,
      displayName: row.authorName,
      role: asRole(row.authorRole),
      reputation: num(row.authorReputation),
      email: row.authorEmail,
    },
    title: row.title,
    bodyMd: row.bodyMd,
    status: row.status,
    isPinned: Boolean(row.isPinned),
    pinnedAt: isoOrNull(row.pinnedAt),
    pinnedByName: row.pinnedByName,
    voteCount: num(row.voteCount),
    commentCount: num(row.commentCount),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    version: num(row.version, 1),
    attachments,
    viewerHasVoted: Boolean(row.viewerHasVoted),
  };
}

async function querySolutions(
  db: DbClient,
  whereSql: string,
  whereParams: unknown[],
  viewer: Pick<SessionUser, 'id'> | null,
  orderSql: string,
): Promise<SolutionItem[]> {
  const params = [...whereParams];
  let voteExpr = `FALSE`;
  if (viewer) {
    params.push(viewer.id);
    voteExpr = `EXISTS (SELECT 1 FROM votes v WHERE v.solution_id = s.id AND v.user_id = $${params.length})`;
  }
  const rows = await db.query<SolutionJoinedRow>(
    `${SOLUTION_SELECT}, ${voteExpr} AS "viewerHasVoted"
     ${SOLUTION_FROM}
     ${whereSql}
     ORDER BY ${orderSql}`,
    params,
  );
  const attachmentsMap = await fetchAttachments(db, 'solution', rows.map((r) => r.id));
  return rows.map((row) => mapSolution(row, attachmentsMap.get(row.id) ?? []));
}

export async function listSolutions(
  db: DbClient,
  postId: string,
  viewer: Pick<SessionUser, 'id'> | null,
): Promise<SolutionItem[]> {
  return querySolutions(
    db,
    `WHERE s.post_id = $1 AND s.status = 'published'`,
    [postId],
    viewer,
    `s.is_pinned DESC, s.vote_count DESC, s.created_at DESC`,
  );
}

export async function getSolutionById(
  db: DbClient,
  solutionId: string,
  viewer: Pick<SessionUser, 'id'> | null,
): Promise<SolutionItem | null> {
  const items = await querySolutions(db, `WHERE s.id = $1 AND s.status = 'published'`, [solutionId], viewer, `s.id`);
  return items[0] ?? null;
}

async function loadSolutionRaw(db: DbClient, solutionId: string): Promise<SolutionRawRow | null> {
  const rows = await db.query<SolutionRawRow>(
    `SELECT s.id, s.post_id AS "postId", s.author_id AS "authorId", s.title, s.body_md AS "bodyMd",
            s.status, s.is_pinned AS "isPinned",
            p.author_id AS "postAuthorId", p.title AS "postTitle", p.status AS "postStatus",
            p.visibility AS "postVisibility", p.group_id AS "postGroupId"
       FROM solutions s JOIN posts p ON p.id = s.post_id
      WHERE s.id = $1`,
    [solutionId],
  );
  return rows[0] ?? null;
}

async function refreshPostSolutionCount(tx: DbClient, postId: string): Promise<void> {
  await tx.query(
    `UPDATE posts SET solution_count = (
       SELECT count(*) FROM solutions WHERE post_id = $1 AND status = 'published'
     ) WHERE id = $1`,
    [postId],
  );
}

async function refreshSolutionCommentCount(tx: DbClient, solutionId: string): Promise<void> {
  await tx.query(
    `UPDATE solutions SET comment_count = (
       SELECT count(*) FROM comments
        WHERE solution_id = $1 AND status = 'published' AND is_deleted = false
     ) WHERE id = $1`,
    [solutionId],
  );
}

export { refreshPostSolutionCount, refreshSolutionCommentCount };

function subjectLabel(post: { type?: string }): string {
  return post.type === 'theory' ? 'bài' : 'đề';
}

export async function createSolution(
  db: Db,
  postId: string,
  user: SessionUser,
  input: SolutionCreateInput,
): Promise<{ solution: SolutionItem }> {
  const post = await getPostForViewer(db, postId, user);
  if (post.status !== 'published') {
    throw err.forbidden('Chỉ có thể nộp lời giải cho bài đăng đã được duyệt.');
  }

  const solutionId = randomUUID();
  await db.tx(async (tx) => {
    await tx.query(
      `INSERT INTO solutions (id, post_id, author_id, title, body_md, status)
       VALUES ($1, $2, $3, $4, $5, 'published')`,
      [solutionId, postId, user.id, input.title ?? '', input.bodyMd],
    );
    await tx.query(
      `INSERT INTO solution_versions (id, solution_id, version, title, body_md, editor_id)
       VALUES ($1, $2, 1, $3, $4, $5)`,
      [randomUUID(), solutionId, input.title ?? '', input.bodyMd, user.id],
    );
    await attachUploads(tx, {
      ids: input.attachmentIds,
      userId: user.id,
      targetType: 'solution',
      targetId: solutionId,
      max: MAX_ATTACHMENTS.solution,
    });
    await refreshPostSolutionCount(tx, postId);

    // Thông báo: tác giả bài + tất cả user đã bookmark bài (khử trùng, trừ người nộp).
    const recipients = new Set<string>([post.author_id]);
    const bookmarkRows = await tx.query<{ userId: string }>(
      'SELECT DISTINCT user_id AS "userId" FROM bookmarks WHERE post_id = $1',
      [postId],
    );
    for (const row of bookmarkRows) recipients.add(row.userId);
    recipients.delete(user.id);

    const message = `${user.displayName} vừa nộp lời giải mới cho ${subjectLabel(post)} "${post.title}".`;
    for (const userId of recipients) {
      await createNotification(tx, {
        userId,
        actorId: user.id,
        type: 'new_solution',
        postId,
        solutionId,
        message,
      });
    }
  });

  const solution = await getSolutionById(db, solutionId, user);
  if (!solution) throw err.internal();
  return { solution };
}

export async function updateSolution(
  db: Db,
  solutionId: string,
  user: SessionUser,
  input: SolutionUpdateInput,
): Promise<{ solution: SolutionItem }> {
  const raw = await loadSolutionRaw(db, solutionId);
  if (!raw) throw err.notFound();
  if (raw.authorId !== user.id) throw err.forbidden('Chỉ tác giả mới được sửa lời giải.');
  if (raw.status !== 'published') throw err.forbidden('Không thể sửa lời giải đã bị ẩn.');

  const nextTitle = input.title !== undefined ? input.title : raw.title;
  const nextBody = input.bodyMd !== undefined ? input.bodyMd : raw.bodyMd;
  const contentChanged = nextTitle !== raw.title || nextBody !== raw.bodyMd;

  await db.tx(async (tx) => {
    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if (input.title !== undefined) set('title', nextTitle);
    if (input.bodyMd !== undefined) set('body_md', nextBody);
    if (input.title !== undefined || input.bodyMd !== undefined || input.attachmentIds !== undefined) {
      set('updated_at', new Date().toISOString());
    }
    if (sets.length > 0) {
      params.push(solutionId);
      await tx.query(`UPDATE solutions SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    }

    if (contentChanged) {
      const [maxRow] = await tx.query<{ max: number | string | null }>(
        'SELECT max(version) AS max FROM solution_versions WHERE solution_id = $1',
        [solutionId],
      );
      await tx.query(
        `INSERT INTO solution_versions (id, solution_id, version, title, body_md, editor_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), solutionId, num(maxRow?.max, 1) + 1, nextTitle, nextBody, user.id],
      );
    }

    if (input.attachmentIds !== undefined) {
      await syncAttachments(tx, {
        targetType: 'solution',
        targetId: solutionId,
        userId: user.id,
        finalIds: input.attachmentIds,
        max: MAX_ATTACHMENTS.solution,
      });
    }
  });

  const solution = await getSolutionById(db, solutionId, user);
  if (!solution) throw err.internal();
  return { solution };
}

export async function deleteSolution(
  db: Db,
  solutionId: string,
  user: SessionUser,
): Promise<{ ok: true }> {
  const raw = await loadSolutionRaw(db, solutionId);
  if (!raw) throw err.notFound();
  if (raw.authorId !== user.id && !isModerator(user)) throw err.forbidden();
  if (raw.status === 'hidden') return { ok: true };

  await db.tx(async (tx) => {
    await tx.query(`UPDATE solutions SET status = 'hidden', updated_at = now() WHERE id = $1`, [solutionId]);
    await refreshPostSolutionCount(tx, raw.postId);
    if (isModerator(user) && raw.authorId !== user.id) {
      await logModeration(tx, {
        moderatorId: user.id,
        action: 'hide_solution',
        targetType: 'solution',
        targetId: solutionId,
        note: 'Ẩn lời giải',
      });
      await createNotification(tx, {
        userId: raw.authorId,
        actorId: user.id,
        type: 'system',
        postId: raw.postId,
        solutionId,
        message: `Lời giải của bạn trong ${subjectLabel({})} "${raw.postTitle}" đã bị ẩn bởi moderator.`,
      });
    }
  });
  return { ok: true };
}

export async function toggleSolutionVote(
  db: Db,
  solutionId: string,
  user: SessionUser,
): Promise<{ voted: boolean; voteCount: number }> {
  const raw = await loadSolutionRaw(db, solutionId);
  if (!raw || raw.status !== 'published') throw err.notFound();
  await getPostForViewer(db, raw.postId, user);
  if (raw.authorId === user.id) {
    throw new AppError('SELF_VOTE_NOT_ALLOWED', 'Bạn không thể tự upvote lời giải của chính mình.', 403);
  }

  return db.tx(async (tx) => {
    const existing = await tx.query<{ id: string }>(
      'SELECT id FROM votes WHERE user_id = $1 AND solution_id = $2',
      [user.id, solutionId],
    );
    let voted: boolean;
    if (existing[0]) {
      await tx.query('DELETE FROM votes WHERE id = $1', [existing[0].id]);
      voted = false;
    } else {
      await tx.query('INSERT INTO votes (id, user_id, solution_id) VALUES ($1, $2, $3)', [
        randomUUID(),
        user.id,
        solutionId,
      ]);
      voted = true;
    }
    const [countRow] = await tx.query<{ count: number | string }>(
      'SELECT count(*)::int AS count FROM votes WHERE solution_id = $1',
      [solutionId],
    );
    const voteCount = num(countRow?.count);
    await tx.query('UPDATE solutions SET vote_count = $2 WHERE id = $1', [solutionId, voteCount]);

    if (voted) {
      const already = await notificationExists(tx, {
        userId: raw.authorId,
        actorId: user.id,
        type: 'solution_vote',
        solutionId,
        postId: raw.postId,
      });
      if (!already) {
        await createNotification(tx, {
          userId: raw.authorId,
          actorId: user.id,
          type: 'solution_vote',
          postId: raw.postId,
          solutionId,
          message: `${user.displayName} đã upvote lời giải của bạn trong ${subjectLabel({})} "${raw.postTitle}".`,
        });
      }
    }
    return { voted, voteCount };
  });
}

export async function setSolutionPinned(
  db: Db,
  solutionId: string,
  user: SessionUser,
  pinned: boolean,
): Promise<{ pinned: boolean; pinnedAt: string | null }> {
  const raw = await loadSolutionRaw(db, solutionId);
  if (!raw) throw err.notFound();
  if (!canPinSolution({ author_id: raw.postAuthorId }, user)) {
    throw err.forbidden('Chỉ chủ bài hoặc moderator mới được ghim đáp án.');
  }
  if (raw.status !== 'published') throw err.badRequest('Chỉ có thể ghim lời giải đang hiển thị.');

  const pinnedAt = pinned ? new Date().toISOString() : null;
  await db.tx(async (tx) => {
    await tx.query(
      `UPDATE solutions SET is_pinned = $2, pinned_by = $3, pinned_at = $4, updated_at = now() WHERE id = $1`,
      [solutionId, pinned, pinned ? user.id : null, pinnedAt],
    );
    if (pinned) {
      const already = await notificationExists(tx, {
        userId: raw.authorId,
        actorId: user.id,
        type: 'solution_pinned',
        solutionId,
        postId: raw.postId,
      });
      if (!already) {
        await createNotification(tx, {
          userId: raw.authorId,
          actorId: user.id,
          type: 'solution_pinned',
          postId: raw.postId,
          solutionId,
          message: `${user.displayName} đã ghim lời giải của bạn làm đáp án chuẩn cho ${subjectLabel({})} "${raw.postTitle}".`,
        });
      }
    }
    await logModeration(tx, {
      moderatorId: user.id,
      action: pinned ? 'pin_solution' : 'unpin_solution',
      targetType: 'solution',
      targetId: solutionId,
      note: pinned ? 'Ghim đáp án chuẩn' : 'Bỏ ghim đáp án',
    });
  });
  return { pinned, pinnedAt };
}

interface VersionRow extends Record<string, unknown> {
  version: number;
  title: string;
  bodyMd: string;
  editorName: string | null;
  createdAt: string | Date;
}

export async function getSolutionVersions(
  db: DbClient,
  solutionId: string,
  viewer: Pick<SessionUser, 'id' | 'role'> | null,
): Promise<VersionEntry[]> {
  const raw = await loadSolutionRaw(db, solutionId);
  if (!raw) throw err.notFound();
  const member = raw.postVisibility === 'group' ? await isGroupMember(db, raw.postGroupId, viewer?.id) : false;
  const visible = canViewPost(
    {
      author_id: raw.postAuthorId,
      visibility: raw.postVisibility,
      group_id: raw.postGroupId,
      status: raw.postStatus,
    },
    viewer,
    member,
  );
  if (!visible) throw err.notFound();
  if (raw.status !== 'published' && !(viewer && (viewer.id === raw.authorId || isModerator(viewer)))) {
    throw err.notFound();
  }

  const rows = await db.query<VersionRow>(
    `SELECT v.version, v.title, v.body_md AS "bodyMd", u.display_name AS "editorName", v.created_at AS "createdAt"
       FROM solution_versions v LEFT JOIN users u ON u.id = v.editor_id
      WHERE v.solution_id = $1
      ORDER BY v.version DESC`,
    [solutionId],
  );
  const max = rows[0]?.version ?? 0;
  return rows.map((row) => ({
    version: num(row.version),
    title: row.title,
    bodyMd: row.bodyMd,
    metadata: parseMetadata({}),
    editorName: row.editorName ?? 'Không rõ',
    createdAt: iso(row.createdAt),
    isCurrent: num(row.version) === max,
  }));
}
