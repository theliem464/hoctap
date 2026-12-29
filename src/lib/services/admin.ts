import type { DbClient } from '../db/types';
import type { AdminData, AdminUser, Role, SessionUser } from '../types';
import { AppError, err } from '../errors';
import { listSubjectsWithChapters } from './subjects';
import { asRole, iso, logModeration, num } from './shared';

export async function getAdminData(db: DbClient): Promise<AdminData> {
  const subjects = await listSubjectsWithChapters(db);
  const userRows = await db.query<{
    id: string;
    email: string;
    displayName: string;
    role: Role;
    reputation: number | string;
    createdAt: string | Date;
    postCount: number | string;
    solutionCount: number | string;
  }>(
    `SELECT u.id, u.email, u.display_name AS "displayName", u.role, u.reputation,
            u.created_at AS "createdAt",
            (SELECT count(*)::int FROM posts p WHERE p.author_id = u.id) AS "postCount",
            (SELECT count(*)::int FROM solutions s WHERE s.author_id = u.id AND s.status = 'published') AS "solutionCount"
       FROM users u
      ORDER BY (u.role = 'admin') DESC, (u.role = 'moderator') DESC, u.created_at ASC`,
  );
  const users: AdminUser[] = userRows.map((row) => ({
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: asRole(row.role),
    reputation: num(row.reputation),
    createdAt: iso(row.createdAt),
    postCount: num(row.postCount),
    solutionCount: num(row.solutionCount),
  }));
  const [statRow] = await db.query<{
    users: number | string;
    posts: number | string;
    solutions: number | string;
    pendingPosts: number | string;
    openReports: number | string;
  }>(
    `SELECT
       (SELECT count(*)::int FROM users) AS users,
       (SELECT count(*)::int FROM posts) AS posts,
       (SELECT count(*)::int FROM solutions WHERE status = 'published') AS solutions,
       (SELECT count(*)::int FROM posts WHERE status = 'pending') AS "pendingPosts",
       (SELECT count(*)::int FROM reports WHERE status = 'open') AS "openReports"`,
  );
  return {
    subjects,
    users,
    stats: {
      users: num(statRow?.users),
      posts: num(statRow?.posts),
      solutions: num(statRow?.solutions),
      pendingPosts: num(statRow?.pendingPosts),
      openReports: num(statRow?.openReports),
    },
  };
}

export async function updateUserRole(
  db: DbClient,
  admin: SessionUser,
  targetUserId: string,
  role: Role,
): Promise<{ user: AdminUser }> {
  if (targetUserId === admin.id && role !== 'admin') {
    throw new AppError('CANNOT_DEMOTE_SELF', 'Bạn không thể tự hạ quyền của chính mình.', 409);
  }
  const rows = await db.query<{
    id: string;
    email: string;
    displayName: string;
    role: Role;
    reputation: number | string;
    createdAt: string | Date;
    postCount: number | string;
    solutionCount: number | string;
  }>(
    `SELECT id, email, display_name AS "displayName", role, reputation, created_at AS "createdAt",
            (SELECT count(*)::int FROM posts p WHERE p.author_id = users.id) AS "postCount",
            (SELECT count(*)::int FROM solutions s WHERE s.author_id = users.id AND s.status = 'published') AS "solutionCount"
       FROM users WHERE id = $1`,
    [targetUserId],
  );
  const target = rows[0];
  if (!target) throw err.notFound('Không tìm thấy người dùng.');

  if (asRole(target.role) !== role) {
    await db.query('UPDATE users SET role = $2, updated_at = now() WHERE id = $1', [targetUserId, role]);
    await logModeration(db, {
      moderatorId: admin.id,
      action: 'change_role',
      targetType: 'user',
      targetId: targetUserId,
      note: `Đổi vai trò ${target.role} → ${role}`,
    });
  }

  return {
    user: {
      id: target.id,
      email: target.email,
      displayName: target.displayName,
      role,
      reputation: num(target.reputation),
      createdAt: iso(target.createdAt),
      postCount: num(target.postCount),
      solutionCount: num(target.solutionCount),
    },
  };
}
