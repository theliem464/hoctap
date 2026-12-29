import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type { GroupMember, GroupSummary, SessionUser } from '../types';
import { AppError, err } from '../errors';
import { slugify } from '../slug';
import { canManageGroup } from '../auth/rbac';
import type { GroupCreateInput, GroupUpdateInput } from '../validation';
import { iso, num } from './shared';

interface GroupRow extends Record<string, unknown> {
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  ownerName: string;
  createdAt: string | Date;
  memberCount?: number | string;
  postCount?: number | string;
  myRole?: 'owner' | 'member';
}

interface MemberRow extends Record<string, unknown> {
  userId: string;
  displayName: string;
  email: string;
  role: 'owner' | 'member';
  joinedAt: string | Date;
}

async function loadMembers(db: DbClient, groupIds: string[]): Promise<Map<string, GroupMember[]>> {
  const map = new Map<string, GroupMember[]>();
  if (groupIds.length === 0) return map;
  const rows = await db.query<MemberRow & { groupId: string }>(
    `SELECT gm.group_id AS "groupId", gm.user_id AS "userId", u.display_name AS "displayName", u.email,
            gm.role, gm.joined_at AS "joinedAt"
       FROM group_members gm JOIN users u ON u.id = gm.user_id
      WHERE gm.group_id = ANY($1::uuid[])
      ORDER BY (gm.role = 'owner') DESC, u.display_name ASC`,
    [groupIds],
  );
  for (const row of rows) {
    const list = map.get(row.groupId) ?? [];
    list.push({
      userId: row.userId,
      displayName: row.displayName,
      email: row.email,
      role: row.role,
      joinedAt: iso(row.joinedAt),
    });
    map.set(row.groupId, list);
  }
  return map;
}

async function fetchGroup(db: DbClient, groupId: string, viewerId?: string): Promise<GroupSummary | null> {
  const rows = await db.query<GroupRow>(
    `SELECT g.id, g.name, g.slug, g.description, g.owner_id AS "ownerId", u.display_name AS "ownerName",
            g.created_at AS "createdAt",
            (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS "memberCount",
            (SELECT count(*)::int FROM posts p WHERE p.group_id = g.id AND p.status = 'published') AS "postCount",
            ${viewerId ? `(SELECT gm2.role FROM group_members gm2 WHERE gm2.group_id = g.id AND gm2.user_id = $2)` : `NULL`} AS "myRole"
       FROM groups g JOIN users u ON u.id = g.owner_id
      WHERE g.id = $1`,
    viewerId ? [groupId, viewerId] : [groupId],
  );
  const row = rows[0];
  if (!row) return null;
  const members = await loadMembers(db, [row.id]);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    memberCount: num(row.memberCount),
    postCount: num(row.postCount),
    myRole: row.myRole === 'owner' ? 'owner' : 'member',
    createdAt: iso(row.createdAt),
    members: members.get(row.id) ?? [],
  };
}

async function loadGroupCore(db: DbClient, groupId: string): Promise<{ id: string; name: string; ownerId: string } | null> {
  const rows = await db.query<{ id: string; name: string; ownerId: string }>(
    'SELECT id, name, owner_id AS "ownerId" FROM groups WHERE id = $1',
    [groupId],
  );
  return rows[0] ?? null;
}

/** Danh sách nhóm mà user là thành viên (kèm danh sách thành viên để quản lý). */
export async function listGroupsForUser(db: DbClient, userId: string): Promise<GroupSummary[]> {
  const rows = await db.query<GroupRow>(
    `SELECT g.id, g.name, g.slug, g.description, g.owner_id AS "ownerId", u.display_name AS "ownerName",
            g.created_at AS "createdAt", gm.role AS "myRole",
            (SELECT count(*)::int FROM group_members gm2 WHERE gm2.group_id = g.id) AS "memberCount",
            (SELECT count(*)::int FROM posts p WHERE p.group_id = g.id AND p.status = 'published') AS "postCount"
       FROM groups g
       JOIN users u ON u.id = g.owner_id
       JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1
      ORDER BY (gm.role = 'owner') DESC, g.created_at DESC`,
    [userId],
  );
  const members = await loadMembers(db, rows.map((r) => r.id));
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    memberCount: num(row.memberCount),
    postCount: num(row.postCount),
    myRole: row.myRole === 'owner' ? 'owner' : 'member',
    createdAt: iso(row.createdAt),
    members: members.get(row.id) ?? [],
  }));
}

/** Các nhóm user có thể chọn khi đăng bài visibility=group. */
export async function listMyGroupOptions(db: DbClient, userId: string): Promise<Array<{ id: string; name: string; myRole: 'owner' | 'member' }>> {
  const rows = await db.query<{ id: string; name: string; myRole: 'owner' | 'member' }>(
    `SELECT g.id, g.name, gm.role AS "myRole"
       FROM groups g JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = $1
      ORDER BY g.name ASC`,
    [userId],
  );
  return rows.map((row) => ({ id: row.id, name: row.name, myRole: row.myRole === 'owner' ? 'owner' : 'member' }));
}

export async function createGroup(
  db: Db,
  user: SessionUser,
  input: GroupCreateInput,
): Promise<{ group: GroupSummary }> {
  const id = randomUUID();
  const base = slugify(input.name, 60) || 'nhom';
  let slug = base;
  for (let i = 0; i < 50; i += 1) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const rows = await db.query('SELECT 1 AS ok FROM groups WHERE slug = $1 LIMIT 1', [candidate]);
    if (rows.length === 0) {
      slug = candidate;
      break;
    }
  }
  await db.tx(async (tx) => {
    await tx.query('INSERT INTO groups (id, name, slug, description, owner_id) VALUES ($1, $2, $3, $4, $5)', [
      id,
      input.name,
      slug,
      input.description ?? '',
      user.id,
    ]);
    await tx.query(`INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'owner')`, [id, user.id]);
  });
  const group = await fetchGroup(db, id, user.id);
  if (!group) throw err.internal();
  return { group };
}

export async function updateGroup(
  db: DbClient,
  groupId: string,
  user: SessionUser,
  input: GroupUpdateInput,
): Promise<{ group: GroupSummary }> {
  const core = await loadGroupCore(db, groupId);
  if (!core) throw err.notFound('Không tìm thấy nhóm.');
  if (!canManageGroup({ owner_id: core.ownerId }, user)) {
    throw err.forbidden('Chỉ trưởng nhóm mới được chỉnh sửa thông tin nhóm.');
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  const set = (column: string, value: unknown): void => {
    params.push(value);
    sets.push(`${column} = $${params.length}`);
  };
  if (input.name !== undefined) set('name', input.name);
  if (input.description !== undefined) set('description', input.description);
  if (sets.length > 0) {
    params.push(groupId);
    await db.query(`UPDATE groups SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  }
  const group = await fetchGroup(db, groupId, user.id);
  if (!group) throw err.internal();
  return { group };
}

export async function deleteGroup(db: DbClient, groupId: string, user: SessionUser): Promise<{ ok: true }> {
  const core = await loadGroupCore(db, groupId);
  if (!core) throw err.notFound('Không tìm thấy nhóm.');
  if (!canManageGroup({ owner_id: core.ownerId }, user)) {
    throw err.forbidden('Chỉ trưởng nhóm mới được xóa nhóm.');
  }
  // posts.group_id ON DELETE CASCADE, group_members ON DELETE CASCADE
  await db.query('DELETE FROM groups WHERE id = $1', [groupId]);
  return { ok: true };
}

export async function addGroupMember(
  db: DbClient,
  groupId: string,
  user: SessionUser,
  email: string,
): Promise<{ member: GroupMember }> {
  const core = await loadGroupCore(db, groupId);
  if (!core) throw err.notFound('Không tìm thấy nhóm.');
  if (!canManageGroup({ owner_id: core.ownerId }, user)) {
    throw err.forbidden('Chỉ trưởng nhóm mới được thêm thành viên.');
  }
  const users = await db.query<{ id: string; displayName: string; email: string }>(
    'SELECT id, display_name AS "displayName", email FROM users WHERE lower(email) = lower($1) LIMIT 1',
    [email.trim()],
  );
  const target = users[0];
  if (!target) throw err.notFound('Không tìm thấy người dùng với email này.');
  const existing = await db.query('SELECT 1 AS ok FROM group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1', [
    groupId,
    target.id,
  ]);
  if (existing[0]) throw err.conflict('ALREADY_MEMBER', 'Người dùng này đã là thành viên của nhóm.');
  await db.query(`INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'member')`, [groupId, target.id]);
  return {
    member: {
      userId: target.id,
      displayName: target.displayName,
      email: target.email,
      role: 'member',
      joinedAt: new Date().toISOString(),
    },
  };
}

export async function removeGroupMember(
  db: DbClient,
  groupId: string,
  user: SessionUser,
  targetUserId: string,
): Promise<{ ok: true }> {
  const core = await loadGroupCore(db, groupId);
  if (!core) throw err.notFound('Không tìm thấy nhóm.');
  if (!canManageGroup({ owner_id: core.ownerId }, user)) {
    throw err.forbidden('Chỉ trưởng nhóm mới được xóa thành viên.');
  }
  const rows = await db.query<{ role: string }>('SELECT role FROM group_members WHERE group_id = $1 AND user_id = $2', [
    groupId,
    targetUserId,
  ]);
  const membership = rows[0];
  if (!membership) throw err.notFound('Người dùng không thuộc nhóm này.');
  if (membership.role === 'owner' || targetUserId === core.ownerId) {
    throw new AppError('CANNOT_REMOVE_OWNER', 'Không thể xóa trưởng nhóm khỏi nhóm.', 403);
  }
  await db.query('DELETE FROM group_members WHERE group_id = $1 AND user_id = $2', [groupId, targetUserId]);
  return { ok: true };
}
