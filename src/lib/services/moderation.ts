import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type {
  ContentStatus,
  ModerationData,
  ModerationLogItem,
  PostSummary,
  ReportItem,
  ReportReason,
  ReportTargetType,
  SessionUser,
} from '../types';
import { err } from '../errors';
import { REPORT_REASON_LABELS } from '../constants';
import type { ReportInput } from '../validation';
import { iso, logModeration, num } from './shared';
import { createNotification } from './shared';
import { getPostForViewer, listPendingPostsForModeration, loadPostForAccess } from './posts';
import { refreshPostSolutionCount, refreshSolutionCommentCount } from './solutions';

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
export async function createReport(db: DbClient, user: SessionUser, input: ReportInput): Promise<{ reportId: string }> {
  let postId: string | null = null;
  let solutionId: string | null = null;
  let commentId: string | null = null;

  if (input.targetType === 'post') {
    const post = await getPostForViewer(db, input.targetId, user);
    if (post.status !== 'published') throw err.notFound();
    postId = post.id;
  } else if (input.targetType === 'solution') {
    const rows = await db.query<{ id: string; postId: string; status: ContentStatus }>(
      `SELECT id, post_id AS "postId", status FROM solutions WHERE id = $1`,
      [input.targetId],
    );
    const row = rows[0];
    if (!row || row.status !== 'published') throw err.notFound();
    await getPostForViewer(db, row.postId, user);
    solutionId = row.id;
  } else {
    const rows = await db.query<{ id: string; postId: string; status: ContentStatus; isDeleted: boolean }>(
      `SELECT id, post_id AS "postId", status, is_deleted AS "isDeleted" FROM comments WHERE id = $1`,
      [input.targetId],
    );
    const row = rows[0];
    if (!row || row.status !== 'published' || row.isDeleted) throw err.notFound();
    await getPostForViewer(db, row.postId, user);
    commentId = row.id;
  }

  const duplicate = await db.query(
    `SELECT 1 AS ok FROM reports
      WHERE reporter_id = $1 AND status = 'open'
        AND post_id IS NOT DISTINCT FROM $2
        AND solution_id IS NOT DISTINCT FROM $3
        AND comment_id IS NOT DISTINCT FROM $4
      LIMIT 1`,
    [user.id, postId, solutionId, commentId],
  );
  if (duplicate[0]) {
    throw err.conflict('ALREADY_REPORTED', 'Bạn đã báo cáo nội dung này và báo cáo đang được xử lý.');
  }

  const reportId = randomUUID();
  await db.query(
    `INSERT INTO reports (id, reporter_id, target_type, post_id, solution_id, comment_id, reason, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [reportId, user.id, input.targetType, postId, solutionId, commentId, input.reason, input.details ?? ''],
  );
  return { reportId };
}

// ---------------------------------------------------------------------------
// Moderation dashboard data
// ---------------------------------------------------------------------------
interface ReportRow extends Record<string, unknown> {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  targetPostId: string | null;
  reason: ReportReason;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  reporterName: string;
  createdAt: string | Date;
  targetTitle: string | null;
  targetExcerpt: string | null;
  targetAuthorName: string | null;
  targetStatus: ContentStatus | null;
}

export async function listOpenReports(db: DbClient): Promise<ReportItem[]> {
  const rows = await db.query<ReportRow>(
    `SELECT r.id, r.target_type AS "targetType",
            COALESCE(r.post_id, r.solution_id, r.comment_id) AS "targetId",
            COALESCE(r.post_id, sol.post_id, cm.post_id) AS "targetPostId",
            r.reason, r.details, r.status::text AS status, r.created_at AS "createdAt",
            ru.display_name AS "reporterName",
            CASE r.target_type
              WHEN 'post' THEN p.title
              WHEN 'solution' THEN COALESCE(NULLIF(sol.title, ''), 'Lời giải của ' || COALESCE(su.display_name, 'ẩn danh'))
              ELSE 'Bình luận' ||
                   CASE WHEN cm.context_type = 'question' AND cm.question_label IS NOT NULL
                        THEN ' · ' || cm.question_label ELSE '' END ||
                   ' của ' || COALESCE(cu.display_name, 'ẩn danh')
            END AS "targetTitle",
            left(CASE r.target_type WHEN 'post' THEN p.body_md WHEN 'solution' THEN sol.body_md ELSE cm.body_md END, 240) AS "targetExcerpt",
            COALESCE(pu.display_name, su.display_name, cu.display_name) AS "targetAuthorName",
            COALESCE(p.status, sol.status, cm.status)::text AS "targetStatus"
       FROM reports r
       JOIN users ru ON ru.id = r.reporter_id
       LEFT JOIN posts p ON p.id = r.post_id
       LEFT JOIN users pu ON pu.id = p.author_id
       LEFT JOIN solutions sol ON sol.id = r.solution_id
       LEFT JOIN users su ON su.id = sol.author_id
       LEFT JOIN comments cm ON cm.id = r.comment_id
       LEFT JOIN users cu ON cu.id = cm.author_id
      WHERE r.status = 'open'
      ORDER BY r.created_at DESC
      LIMIT 50`,
  );
  return rows.map((row) => ({
    id: row.id,
    targetType: row.targetType,
    targetId: row.targetId,
    reason: row.reason,
    details: row.details ?? '',
    status: row.status,
    reporterName: row.reporterName,
    createdAt: iso(row.createdAt),
    targetTitle: row.targetTitle ?? 'Nội dung không xác định',
    targetExcerpt: row.targetExcerpt ?? '',
    targetAuthorName: row.targetAuthorName ?? 'Không rõ',
    targetPostId: row.targetPostId,
    targetStatus: row.targetStatus ?? 'published',
  }));
}

export async function listModerationLogs(db: DbClient, limit = 30): Promise<ModerationLogItem[]> {
  const rows = await db.query<{
    id: string;
    moderatorName: string;
    action: string;
    targetType: string;
    targetId: string | null;
    note: string;
    createdAt: string | Date;
  }>(
    `SELECT ml.id, COALESCE(u.display_name, 'Hệ thống') AS "moderatorName", ml.action,
            ml.target_type AS "targetType", ml.target_id AS "targetId", ml.note, ml.created_at AS "createdAt"
       FROM moderation_logs ml LEFT JOIN users u ON u.id = ml.moderator_id
      ORDER BY ml.created_at DESC
      LIMIT $1`,
    [limit],
  );
  return rows.map((row) => ({
    id: row.id,
    moderatorName: row.moderatorName,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    note: row.note ?? '',
    createdAt: iso(row.createdAt),
  }));
}

export interface ModerationDataFull extends ModerationData {
  pendingPosts: PostSummary[];
}

export async function getModerationData(db: DbClient): Promise<ModerationDataFull> {
  const pendingPosts = await listPendingPostsForModeration(db);
  const openReports = await listOpenReports(db);
  const logs = await listModerationLogs(db, 30);
  const [counts] = await db.query<{ pendingPosts: number | string; openReports: number | string; logs: number | string }>(
    `SELECT
       (SELECT count(*)::int FROM posts WHERE status = 'pending') AS "pendingPosts",
       (SELECT count(*)::int FROM reports WHERE status = 'open') AS "openReports",
       (SELECT count(*)::int FROM moderation_logs) AS logs`,
  );
  return {
    pendingPosts,
    openReports,
    logs,
    counts: {
      pendingPosts: num(counts?.pendingPosts),
      openReports: num(counts?.openReports),
      logs: num(counts?.logs),
    },
  };
}

// ---------------------------------------------------------------------------
// Post moderation
// ---------------------------------------------------------------------------
export type ModerationPostAction = 'approve' | 'reject' | 'hide' | 'restore';

export async function moderatePost(
  db: Db,
  postId: string,
  moderator: SessionUser,
  action: ModerationPostAction,
  note = '',
): Promise<{ ok: true; status: ContentStatus }> {
  const post = await loadPostForAccess(db, postId);
  if (!post) throw err.notFound('Không tìm thấy bài đăng.');

  let nextStatus: ContentStatus;
  if (action === 'approve') {
    if (post.status !== 'pending') throw err.conflict('DUPLICATE', 'Chỉ có thể duyệt bài đang ở trạng thái chờ duyệt.');
    nextStatus = 'published';
  } else if (action === 'reject') {
    if (post.status !== 'pending') throw err.conflict('DUPLICATE', 'Chỉ có thể từ chối bài đang ở trạng thái chờ duyệt.');
    nextStatus = 'rejected';
  } else if (action === 'hide') {
    if (post.status === 'hidden') throw err.conflict('DUPLICATE', 'Bài đăng này đã bị ẩn.');
    if (post.status === 'rejected') {
      throw err.conflict('DUPLICATE', 'Bài đã bị từ chối; dùng "khôi phục" nếu muốn đăng lại.');
    }
    nextStatus = 'hidden';
  } else {
    if (post.status !== 'hidden' && post.status !== 'rejected') {
      throw err.conflict('DUPLICATE', 'Chỉ khôi phục được bài đã bị ẩn hoặc bị từ chối.');
    }
    nextStatus = 'published';
  }

  const messages: Record<ModerationPostAction, string> = {
    approve: `Bài đăng "${post.title}" của bạn đã được duyệt.`,
    reject: `Bài đăng "${post.title}" của bạn đã bị từ chối.${note ? ` Lý do: ${note}` : ''}`,
    hide: `Bài đăng "${post.title}" của bạn đã bị ẩn bởi moderator.${note ? ` Ghi chú: ${note}` : ''}`,
    restore: `Bài đăng "${post.title}" của bạn đã được khôi phục.`,
  };

  const nowIso = new Date().toISOString();
  await db.tx(async (tx) => {
    if (nextStatus === 'published') {
      await tx.query(
        `UPDATE posts SET status = $2, published_at = COALESCE(published_at, $3), updated_at = $3 WHERE id = $1`,
        [postId, nextStatus, nowIso],
      );
    } else {
      await tx.query(`UPDATE posts SET status = $2, updated_at = $3 WHERE id = $1`, [postId, nextStatus, nowIso]);
    }
    await logModeration(tx, {
      moderatorId: moderator.id,
      action: `${action}_post`,
      targetType: 'post',
      targetId: postId,
      note: note || messages[action],
    });
    await createNotification(tx, {
      userId: post.author_id,
      actorId: moderator.id,
      type: 'system',
      postId,
      message: messages[action],
    });
  });

  return { ok: true, status: nextStatus };
}

// ---------------------------------------------------------------------------
// Report resolution
// ---------------------------------------------------------------------------
interface FullReportRow extends Record<string, unknown> {
  id: string;
  reporterId: string;
  targetType: ReportTargetType;
  postId: string | null;
  solutionId: string | null;
  commentId: string | null;
  reason: ReportReason;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
}

export async function resolveReport(
  db: Db,
  reportId: string,
  moderator: SessionUser,
  action: 'hide_target' | 'dismiss',
  note = '',
): Promise<{ ok: true; status: 'resolved' | 'dismissed' }> {
  const rows = await db.query<FullReportRow>(
    `SELECT id, reporter_id AS "reporterId", target_type AS "targetType", post_id AS "postId",
            solution_id AS "solutionId", comment_id AS "commentId", reason, details, status::text AS status
       FROM reports WHERE id = $1`,
    [reportId],
  );
  const report = rows[0];
  if (!report) throw err.notFound('Không tìm thấy báo cáo.');
  if (report.status !== 'open') throw err.conflict('DUPLICATE', 'Báo cáo này đã được xử lý trước đó.');

  const reasonLabel = REPORT_REASON_LABELS[report.reason] ?? report.reason;
  const resolutionNote = note || (action === 'dismiss' ? 'Bỏ qua báo cáo' : `Ẩn nội dung vi phạm (${reasonLabel})`);
  const nowIso = new Date().toISOString();

  if (action === 'dismiss') {
    await db.tx(async (tx) => {
      await tx.query(
        `UPDATE reports SET status = 'dismissed', resolved_by = $2, resolution_note = $3, resolved_at = $4 WHERE id = $1`,
        [reportId, moderator.id, resolutionNote, nowIso],
      );
      await logModeration(tx, {
        moderatorId: moderator.id,
        action: 'dismiss_report',
        targetType: 'report',
        targetId: reportId,
        note: resolutionNote,
      });
      await createNotification(tx, {
        userId: report.reporterId,
        actorId: moderator.id,
        type: 'report_update',
        postId: report.postId,
        message: `Báo cáo của bạn (${reasonLabel}) đã được xem xét và bỏ qua. Cảm ơn bạn đã phản hồi.`,
      });
    });
    return { ok: true, status: 'dismissed' };
  }

  // hide_target
  await db.tx(async (tx) => {
    // Ghi nhận TRƯỚC khi đóng báo cáo: mọi báo cáo đang mở trên cùng nội dung đều được xử lý,
    // nên tất cả người đã báo cáo (kể cả không phải người mở báo cáo đang xử lý) đều được thông báo kết quả.
    const targetColumn =
      report.targetType === 'post' ? 'post_id' : report.targetType === 'solution' ? 'solution_id' : 'comment_id';
    const targetId =
      report.targetType === 'post' ? report.postId : report.targetType === 'solution' ? report.solutionId : report.commentId;
    const reporters = targetId
      ? await tx.query<{ reporterId: string }>(
          `SELECT DISTINCT reporter_id AS "reporterId" FROM reports
            WHERE status = 'open' AND target_type = $1 AND ${targetColumn} = $2`,
          [report.targetType, targetId],
        )
      : [{ reporterId: report.reporterId }];

    if (report.targetType === 'post' && report.postId) {
      const posts = await tx.query<{ authorId: string; title: string }>(
        `UPDATE posts SET status = 'hidden', updated_at = $2 WHERE id = $1
         RETURNING author_id AS "authorId", title`,
        [report.postId, nowIso],
      );
      const post = posts[0];
      if (post) {
        await logModeration(tx, {
          moderatorId: moderator.id,
          action: 'hide_post',
          targetType: 'post',
          targetId: report.postId,
          note: resolutionNote,
        });
        await createNotification(tx, {
          userId: post.authorId,
          actorId: moderator.id,
          type: 'system',
          postId: report.postId,
          message: `Bài đăng "${post.title}" của bạn đã bị ẩn sau khi xem xét báo cáo (${reasonLabel}).`,
        });
      }
      await tx.query(
        `UPDATE reports SET status = 'resolved', resolved_by = $2, resolution_note = $3, resolved_at = $4
          WHERE post_id = $1 AND status = 'open'`,
        [report.postId, moderator.id, resolutionNote, nowIso],
      );
    } else if (report.targetType === 'solution' && report.solutionId) {
      const solutions = await tx.query<{ postId: string; authorId: string; title: string; postTitle: string }>(
        `UPDATE solutions sol SET status = 'hidden', updated_at = $2
           FROM posts p
          WHERE sol.id = $1 AND p.id = sol.post_id
         RETURNING sol.post_id AS "postId", sol.author_id AS "authorId", sol.title, p.title AS "postTitle"`,
        [report.solutionId, nowIso],
      );
      const sol = solutions[0];
      if (sol) {
        await refreshPostSolutionCount(tx, sol.postId);
        await logModeration(tx, {
          moderatorId: moderator.id,
          action: 'hide_solution',
          targetType: 'solution',
          targetId: report.solutionId,
          note: resolutionNote,
        });
        await createNotification(tx, {
          userId: sol.authorId,
          actorId: moderator.id,
          type: 'system',
          postId: sol.postId,
          solutionId: report.solutionId,
          message: `Lời giải của bạn trong "${sol.postTitle}" đã bị ẩn sau khi xem xét báo cáo (${reasonLabel}).`,
        });
      }
      await tx.query(
        `UPDATE reports SET status = 'resolved', resolved_by = $2, resolution_note = $3, resolved_at = $4
          WHERE solution_id = $1 AND status = 'open'`,
        [report.solutionId, moderator.id, resolutionNote, nowIso],
      );
    } else if (report.targetType === 'comment' && report.commentId) {
      const comments = await tx.query<{
        postId: string;
        solutionId: string | null;
        authorId: string;
        postTitle: string;
      }>(
        `UPDATE comments c SET status = 'hidden', updated_at = $2
           FROM posts p
          WHERE c.id = $1 AND p.id = c.post_id
         RETURNING c.post_id AS "postId", c.solution_id AS "solutionId", c.author_id AS "authorId", p.title AS "postTitle"`,
        [report.commentId, nowIso],
      );
      const cm = comments[0];
      if (cm) {
        if (cm.solutionId) await refreshSolutionCommentCount(tx, cm.solutionId);
        await logModeration(tx, {
          moderatorId: moderator.id,
          action: 'hide_comment',
          targetType: 'comment',
          targetId: report.commentId,
          note: resolutionNote,
        });
        await createNotification(tx, {
          userId: cm.authorId,
          actorId: moderator.id,
          type: 'system',
          postId: cm.postId,
          solutionId: cm.solutionId,
          commentId: report.commentId,
          message: `Bình luận của bạn trong "${cm.postTitle}" đã bị ẩn sau khi xem xét báo cáo (${reasonLabel}).`,
        });
      }
      await tx.query(
        `UPDATE reports SET status = 'resolved', resolved_by = $2, resolution_note = $3, resolved_at = $4
          WHERE comment_id = $1 AND status = 'open'`,
        [report.commentId, moderator.id, resolutionNote, nowIso],
      );
    }

    for (const row of reporters) {
      await createNotification(tx, {
        userId: row.reporterId,
        actorId: moderator.id,
        type: 'report_update',
        postId: report.postId,
        message: `Báo cáo của bạn (${reasonLabel}) đã được xử lý: nội dung vi phạm đã bị ẩn. Cảm ơn bạn đã phản hồi.`,
      });
    }
  });

  return { ok: true, status: 'resolved' };
}
