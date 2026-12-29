import type { DbClient } from '../db/types';
import type { NotificationItem, NotificationType } from '../types';
import { iso, isoOrNull, num } from './shared';

interface NotificationRow extends Record<string, unknown> {
  id: string;
  type: NotificationType;
  message: string;
  postId: string | null;
  solutionId: string | null;
  commentId: string | null;
  actorName: string | null;
  readAt: string | Date | null;
  createdAt: string | Date;
}

export interface NotificationList {
  notifications: NotificationItem[];
  unreadCount: number;
}

export async function listNotifications(
  db: DbClient,
  userId: string,
  options: { unreadOnly?: boolean; limit?: number } = {},
): Promise<NotificationList> {
  const limit = Math.min(100, Math.max(1, options.limit ?? 50));
  const rows = await db.query<NotificationRow>(
    `SELECT n.id, n.type, n.message, n.post_id AS "postId", n.solution_id AS "solutionId",
            n.comment_id AS "commentId", a.display_name AS "actorName", n.read_at AS "readAt",
            n.created_at AS "createdAt"
       FROM notifications n
       LEFT JOIN users a ON a.id = n.actor_id
      WHERE n.user_id = $1 ${options.unreadOnly ? 'AND n.read_at IS NULL' : ''}
      ORDER BY n.created_at DESC
      LIMIT $2`,
    [userId, limit],
  );
  const [countRow] = await db.query<{ count: number | string }>(
    'SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
    [userId],
  );
  return {
    unreadCount: num(countRow?.count),
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      message: row.message,
      postId: row.postId,
      solutionId: row.solutionId,
      commentId: row.commentId,
      actorName: row.actorName,
      readAt: isoOrNull(row.readAt),
      createdAt: iso(row.createdAt),
    })),
  };
}

export async function getUnreadCount(db: DbClient, userId: string): Promise<number> {
  const [row] = await db.query<{ count: number | string }>(
    'SELECT count(*)::int AS count FROM notifications WHERE user_id = $1 AND read_at IS NULL',
    [userId],
  );
  return num(row?.count);
}

export async function markNotificationsRead(
  db: DbClient,
  userId: string,
  input: { all?: boolean; ids?: string[] },
): Promise<{ ok: true; unreadCount: number }> {
  if (input.all) {
    await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [userId]);
  } else if (input.ids && input.ids.length > 0) {
    await db.query(
      'UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND id = ANY($2::uuid[])',
      [userId, input.ids],
    );
  }
  const unreadCount = await getUnreadCount(db, userId);
  return { ok: true, unreadCount };
}
