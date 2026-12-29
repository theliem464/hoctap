import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type {
  Attachment,
  CommentCollections,
  CommentContext,
  CommentItem,
  ContentStatus,
  SessionUser,
  VersionEntry,
} from '../types';
import { AppError, err } from '../errors';
import { MAX_ATTACHMENTS } from '../constants';
import { canDeleteContent, canViewPost, isModerator } from '../auth/rbac';
import type { CommentCreateInput, CommentUpdateInput } from '../validation';
import { asRole, createNotification, iso, logModeration, num } from './shared';
import { attachUploads, fetchAttachments, syncAttachments } from './uploads';
import { getPostForViewer, isGroupMember, loadPostForAccess } from './posts';
import { refreshSolutionCommentCount } from './solutions';

interface CommentRow extends Record<string, unknown> {
  id: string;
  postId: string;
  solutionId: string | null;
  parentId: string | null;
  contextType: CommentContext;
  questionLabel: string | null;
  bodyMd: string;
  status: ContentStatus;
  isDeleted: boolean;
  voteCount: number | string;
  createdAt: string | Date;
  updatedAt: string | Date;
  authorId: string;
  authorName: string;
  authorRole: string;
  authorReputation: number | string;
  version: number | string;
  viewerHasVoted: boolean;
}

const COMMENT_SELECT = `
  SELECT c.id, c.post_id AS "postId", c.solution_id AS "solutionId", c.parent_id AS "parentId",
         c.context_type AS "contextType", c.question_label AS "questionLabel", c.body_md AS "bodyMd",
         c.status, c.is_deleted AS "isDeleted", c.vote_count AS "voteCount",
         c.created_at AS "createdAt", c.updated_at AS "updatedAt",
         u.id AS "authorId", u.display_name AS "authorName", u.role AS "authorRole",
         u.reputation AS "authorReputation",
         (SELECT COALESCE(max(cv.version), 1) FROM comment_versions cv WHERE cv.comment_id = c.id) AS version`;

const COMMENT_FROM = `
    FROM comments c
    JOIN users u ON u.id = c.author_id`;

function mapComment(row: CommentRow, attachments: Attachment[], replies: CommentItem[] = []): CommentItem {
  return {
    id: row.id,
    postId: row.postId,
    solutionId: row.solutionId,
    parentId: row.parentId,
    author: {
      id: row.authorId,
      displayName: row.authorName,
      role: asRole(row.authorRole),
      reputation: num(row.authorReputation),
    },
    contextType: row.contextType,
    questionLabel: row.questionLabel,
    bodyMd: row.bodyMd,
    status: row.status,
    isDeleted: Boolean(row.isDeleted),
    voteCount: num(row.voteCount),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    version: num(row.version, 1),
    attachments,
    viewerHasVoted: Boolean(row.viewerHasVoted),
    replies,
  };
}

async function queryCommentRows(
  db: DbClient,
  whereSql: string,
  params: unknown[],
  viewer: Pick<SessionUser, 'id'> | null,
  orderSql: string,
): Promise<CommentRow[]> {
  const allParams = [...params];
  let voteExpr = 'FALSE';
  if (viewer) {
    allParams.push(viewer.id);
    voteExpr = `EXISTS (SELECT 1 FROM votes v WHERE v.comment_id = c.id AND v.user_id = $${allParams.length})`;
  }
  return db.query<CommentRow>(
    `${COMMENT_SELECT}, ${voteExpr} AS "viewerHasVoted" ${COMMENT_FROM} ${whereSql} ORDER BY ${orderSql}`,
    allParams,
  );
}

/**
 * Toàn bộ bình luận hiển thị của một bài đăng, gom theo ngữ cảnh:
 * - general: bình luận chung / theo câu hỏi (không gắn lời giải).
 * - bySolution: bình luận gắn với từng lời giải.
 * Bình luận đã xóa mềm hoặc bị ẩn không trả về; reply của chúng được đưa lên cấp gốc.
 */
export async function listCommentsByPost(
  db: DbClient,
  postId: string,
  viewer: Pick<SessionUser, 'id'> | null,
): Promise<CommentCollections> {
  const rows = await queryCommentRows(
    db,
    `WHERE c.post_id = $1 AND c.status = 'published' AND c.is_deleted = false`,
    [postId],
    viewer,
    `c.created_at ASC`,
  );
  const attachmentsMap = await fetchAttachments(db, 'comment', rows.map((r) => r.id));
  const map = new Map<string, CommentItem>();
  for (const row of rows) {
    map.set(row.id, mapComment(row, attachmentsMap.get(row.id) ?? [], []));
  }
  const general: CommentItem[] = [];
  const bySolution: Record<string, CommentItem[]> = {};
  for (const row of rows) {
    const item = map.get(row.id)!;
    const parent = row.parentId ? map.get(row.parentId) : undefined;
    if (parent) {
      parent.replies.push(item);
      continue;
    }
    if (row.solutionId) {
      (bySolution[row.solutionId] ??= []).push(item);
    } else {
      general.push(item);
    }
  }
  return { general, bySolution };
}

export async function getCommentById(
  db: DbClient,
  commentId: string,
  viewer: Pick<SessionUser, 'id'> | null,
): Promise<CommentItem | null> {
  const rows = await queryCommentRows(
    db,
    `WHERE c.id = $1 AND c.status = 'published' AND c.is_deleted = false`,
    [commentId],
    viewer,
    `c.created_at ASC`,
  );
  const row = rows[0];
  if (!row) return null;
  const attachmentsMap = await fetchAttachments(db, 'comment', [row.id]);
  return mapComment(row, attachmentsMap.get(row.id) ?? [], []);
}

interface CommentRawRow extends Record<string, unknown> {
  id: string;
  postId: string;
  solutionId: string | null;
  parentId: string | null;
  authorId: string;
  bodyMd: string;
  status: ContentStatus;
  isDeleted: boolean;
  contextType: CommentContext;
  questionLabel: string | null;
  postTitle: string;
}

async function loadCommentRaw(db: DbClient, commentId: string): Promise<CommentRawRow | null> {
  const rows = await db.query<CommentRawRow>(
    `SELECT c.id, c.post_id AS "postId", c.solution_id AS "solutionId", c.parent_id AS "parentId",
            c.author_id AS "authorId", c.body_md AS "bodyMd", c.status, c.is_deleted AS "isDeleted",
            c.context_type AS "contextType", c.question_label AS "questionLabel", p.title AS "postTitle"
       FROM comments c JOIN posts p ON p.id = c.post_id
      WHERE c.id = $1`,
    [commentId],
  );
  return rows[0] ?? null;
}

export async function createComment(
  db: Db,
  postId: string,
  user: SessionUser,
  input: CommentCreateInput,
): Promise<{ comment: CommentItem }> {
  const post = await getPostForViewer(db, postId, user);
  if (post.status !== 'published') {
    throw err.forbidden('Chỉ có thể bình luận trên bài đăng đã được duyệt.');
  }

  let parent: { id: string; solutionId: string | null; contextType: CommentContext; questionLabel: string | null; authorId: string } | null =
    null;
  if (input.parentId) {
    const parentRows = await db.query<{
      id: string;
      postId: string;
      solutionId: string | null;
      contextType: CommentContext;
      questionLabel: string | null;
      authorId: string;
      status: ContentStatus;
      isDeleted: boolean;
    }>(
      `SELECT id, post_id AS "postId", solution_id AS "solutionId", context_type AS "contextType",
              question_label AS "questionLabel", author_id AS "authorId", status, is_deleted AS "isDeleted"
         FROM comments WHERE id = $1`,
      [input.parentId],
    );
    const p = parentRows[0];
    if (!p || p.postId !== postId || p.status !== 'published' || p.isDeleted) {
      throw err.validation([{ path: 'parentId', message: 'Bình luận cha không hợp lệ.' }]);
    }
    parent = { id: p.id, solutionId: p.solutionId, contextType: p.contextType, questionLabel: p.questionLabel, authorId: p.authorId };
  }

  // Xác định ngữ cảnh: lời giải / câu hỏi / bài đăng.
  let solutionId: string | null = input.solutionId ?? null;
  let solutionAuthorId: string | null = null;
  if (parent?.solutionId) {
    if (solutionId && solutionId !== parent.solutionId) {
      throw err.validation([{ path: 'solutionId', message: 'Trả lời phải cùng lời giải với bình luận cha.' }]);
    }
    solutionId = parent.solutionId;
  }
  if (solutionId) {
    const solRows = await db.query<{ id: string; postId: string; authorId: string; status: ContentStatus }>(
      `SELECT id, post_id AS "postId", author_id AS "authorId", status FROM solutions WHERE id = $1`,
      [solutionId],
    );
    const sol = solRows[0];
    if (!sol || sol.postId !== postId || sol.status !== 'published') {
      throw err.validation([{ path: 'solutionId', message: 'Lời giải không thuộc bài đăng này.' }]);
    }
    solutionAuthorId = sol.authorId;
  }

  let contextType: CommentContext;
  let questionLabel: string | null = null;
  if (solutionId) {
    contextType = 'solution';
  } else {
    const wantsQuestion = input.contextType === 'question' || parent?.contextType === 'question';
    if (wantsQuestion) {
      contextType = 'question';
      const label = (input.questionLabel ?? parent?.questionLabel ?? '').trim();
      if (!label) {
        throw err.validation([{ path: 'questionLabel', message: 'Vui lòng nhập câu hỏi đang thảo luận (vd. Câu 2b).' }]);
      }
      if (label.length > 40) {
        throw err.validation([{ path: 'questionLabel', message: 'Nhãn câu hỏi tối đa 40 ký tự.' }]);
      }
      questionLabel = label;
    } else {
      contextType = 'post';
    }
  }

  const commentId = randomUUID();
  const recipients = new Set<string>();
  if (solutionId && solutionAuthorId) recipients.add(solutionAuthorId);
  if (!solutionId) recipients.add(post.author_id);
  if (parent) recipients.add(parent.authorId);
  recipients.delete(user.id);

  await db.tx(async (tx) => {
    await tx.query(
      `INSERT INTO comments (id, post_id, solution_id, author_id, parent_id, context_type, question_label, body_md)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [commentId, postId, solutionId, user.id, parent?.id ?? null, contextType, questionLabel, input.bodyMd],
    );
    await tx.query(
      `INSERT INTO comment_versions (id, comment_id, version, body_md, editor_id) VALUES ($1, $2, 1, $3, $4)`,
      [randomUUID(), commentId, input.bodyMd, user.id],
    );
    await attachUploads(tx, {
      ids: input.attachmentIds,
      userId: user.id,
      targetType: 'comment',
      targetId: commentId,
      max: MAX_ATTACHMENTS.comment,
    });
    if (solutionId) await refreshSolutionCommentCount(tx, solutionId);

    const contextText = solutionId ? 'lời giải' : questionLabel ? `câu ${questionLabel}` : 'bài đăng';
    const message = `${user.displayName} đã bình luận về ${contextText} trong "${post.title}".`;
    for (const userId of recipients) {
      await createNotification(tx, {
        userId,
        actorId: user.id,
        type: 'new_comment',
        postId,
        solutionId,
        commentId,
        message,
      });
    }
  });

  const comment = await getCommentById(db, commentId, user);
  if (!comment) throw err.internal();
  return { comment };
}

export async function updateComment(
  db: Db,
  commentId: string,
  user: SessionUser,
  input: CommentUpdateInput,
): Promise<{ comment: CommentItem }> {
  const raw = await loadCommentRaw(db, commentId);
  if (!raw) throw err.notFound();
  if (raw.authorId !== user.id) throw err.forbidden('Chỉ tác giả mới được sửa bình luận.');
  if (raw.status !== 'published' || raw.isDeleted) throw err.forbidden('Bình luận này không thể chỉnh sửa.');

  const changed = input.bodyMd !== raw.bodyMd;
  await db.tx(async (tx) => {
    await tx.query(`UPDATE comments SET body_md = $2, updated_at = now() WHERE id = $1`, [commentId, input.bodyMd]);
    if (changed) {
      const [maxRow] = await tx.query<{ max: number | string | null }>(
        'SELECT max(version) AS max FROM comment_versions WHERE comment_id = $1',
        [commentId],
      );
      await tx.query(
        `INSERT INTO comment_versions (id, comment_id, version, body_md, editor_id) VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), commentId, num(maxRow?.max, 1) + 1, input.bodyMd, user.id],
      );
    }
  });

  const comment = await getCommentById(db, commentId, user);
  if (!comment) throw err.internal();
  return { comment };
}

export async function deleteComment(db: Db, commentId: string, user: SessionUser): Promise<{ ok: true }> {
  const raw = await loadCommentRaw(db, commentId);
  if (!raw) throw err.notFound();
  if (!canDeleteContent(raw.authorId, user)) throw err.forbidden();
  if (raw.isDeleted) return { ok: true };

  const byModerator = isModerator(user) && raw.authorId !== user.id;
  await db.tx(async (tx) => {
    await tx.query(`UPDATE comments SET is_deleted = true, updated_at = now() WHERE id = $1`, [commentId]);
    if (raw.solutionId) await refreshSolutionCommentCount(tx, raw.solutionId);
    if (byModerator) {
      await logModeration(tx, {
        moderatorId: user.id,
        action: 'delete_comment',
        targetType: 'comment',
        targetId: commentId,
        note: 'Xóa bình luận vi phạm',
      });
      await createNotification(tx, {
        userId: raw.authorId,
        actorId: user.id,
        type: 'system',
        postId: raw.postId,
        solutionId: raw.solutionId,
        commentId,
        message: `Bình luận của bạn trong "${raw.postTitle}" đã bị xóa bởi moderator.`,
      });
    }
  });
  return { ok: true };
}

export async function toggleCommentVote(
  db: Db,
  commentId: string,
  user: SessionUser,
): Promise<{ voted: boolean; voteCount: number }> {
  const raw = await loadCommentRaw(db, commentId);
  if (!raw || raw.status !== 'published' || raw.isDeleted) throw err.notFound();
  await getPostForViewer(db, raw.postId, user);
  if (raw.authorId === user.id) {
    throw new AppError('SELF_VOTE_NOT_ALLOWED', 'Bạn không thể tự upvote bình luận của chính mình.', 403);
  }

  return db.tx(async (tx) => {
    const existing = await tx.query<{ id: string }>('SELECT id FROM votes WHERE user_id = $1 AND comment_id = $2', [
      user.id,
      commentId,
    ]);
    let voted: boolean;
    if (existing[0]) {
      await tx.query('DELETE FROM votes WHERE id = $1', [existing[0].id]);
      voted = false;
    } else {
      await tx.query('INSERT INTO votes (id, user_id, comment_id) VALUES ($1, $2, $3)', [
        randomUUID(),
        user.id,
        commentId,
      ]);
      voted = true;
    }
    const [countRow] = await tx.query<{ count: number | string }>(
      'SELECT count(*)::int AS count FROM votes WHERE comment_id = $1',
      [commentId],
    );
    const voteCount = num(countRow?.count);
    await tx.query('UPDATE comments SET vote_count = $2 WHERE id = $1', [commentId, voteCount]);
    return { voted, voteCount };
  });
}

interface CommentVersionRow extends Record<string, unknown> {
  version: number;
  bodyMd: string;
  editorName: string | null;
  createdAt: string | Date;
}

export async function getCommentVersions(
  db: DbClient,
  commentId: string,
  viewer: Pick<SessionUser, 'id' | 'role'> | null,
): Promise<VersionEntry[]> {
  const raw = await loadCommentRaw(db, commentId);
  if (!raw) throw err.notFound();
  const post = await loadPostForAccess(db, raw.postId);
  if (!post) throw err.notFound();
  const member = post.visibility === 'group' ? await isGroupMember(db, post.group_id, viewer?.id) : false;
  const visible = canViewPost(post, viewer, member);
  if (!visible) throw err.notFound();
  const privileged = !!viewer && (viewer.id === raw.authorId || isModerator(viewer));
  if ((raw.status !== 'published' || raw.isDeleted) && !privileged) throw err.notFound();

  const rows = await db.query<CommentVersionRow>(
    `SELECT v.version, v.body_md AS "bodyMd", u.display_name AS "editorName", v.created_at AS "createdAt"
       FROM comment_versions v LEFT JOIN users u ON u.id = v.editor_id
      WHERE v.comment_id = $1
      ORDER BY v.version DESC`,
    [commentId],
  );
  const max = rows[0]?.version ?? 0;
  return rows.map((row) => ({
    version: num(row.version),
    title: raw.questionLabel ? `Bình luận · ${raw.questionLabel}` : 'Bình luận',
    bodyMd: row.bodyMd,
    metadata: {},
    editorName: row.editorName ?? 'Không rõ',
    createdAt: iso(row.createdAt),
    isCurrent: num(row.version) === max,
  }));
}
