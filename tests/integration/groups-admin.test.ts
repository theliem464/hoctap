import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  addGroupMember,
  createGroup,
  deleteGroup,
  listGroupsForUser,
  listMyGroupOptions,
  removeGroupMember,
  updateGroup,
} from '@/lib/services/groups';
import { getAdminData, updateUserRole } from '@/lib/services/admin';
import { listModerationLogs } from '@/lib/services/moderation';
import { createPost, getPostDetail, listPosts } from '@/lib/services/posts';
import { listSubjectsWithChapters } from '@/lib/services/subjects';
import { groupCreateSchema, groupUpdateSchema, postCreateSchema } from '@/lib/validation';

let ctx: TestContext;
let g1: string; // K65 – Giải tích 1 (CLC): owner an, members an/linh/duc/mod
let g2: string; // Ôn thi Giải tích 1 – HK1: owner linh, members linh/an
let gtId: string;
let anNewGroup: string;
let linhDupGroup: string;

async function idOf(sql: string, params: unknown[], label: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>(sql, params);
  if (!row) throw new Error(`Không tìm thấy ${label}`);
  return row.id;
}

async function changeRoleLogs(userId: string): Promise<Array<{ action: string; note: string; moderatorId: string; targetType: string }>> {
  return ctx.db.query(
    `SELECT action, note, moderator_id AS "moderatorId", target_type AS "targetType"
       FROM moderation_logs WHERE target_id = $1 AND action = 'change_role' ORDER BY created_at`,
    [userId],
  );
}

beforeAll(async () => {
  ctx = await setupTestDb();
  g1 = await idOf('SELECT id FROM groups WHERE slug = $1', ['k65-giai-tich-1-clc'], 'g1');
  g2 = await idOf('SELECT id FROM groups WHERE slug = $1', ['on-thi-giai-tich-1-hk1'], 'g2');
  gtId = await idOf('SELECT id FROM subjects WHERE slug = $1', ['giai-tich-1'], 'môn Giải tích 1');
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('nhóm học tập: liệt kê & lựa chọn nhóm khi đăng bài', () => {
  it('listGroupsForUser: an quản lý 2 nhóm (nhóm mình sở hữu đứng trước), đủ thành viên & đếm bài', async () => {
    const groups = await listGroupsForUser(ctx.db, ctx.users.an.id);
    expect(groups.map((g) => g.id)).toEqual([g1, g2]);
    expect(groups[0]).toMatchObject({
      name: 'K65 – Giải tích 1 (CLC)',
      slug: 'k65-giai-tich-1-clc',
      ownerId: ctx.users.an.id,
      ownerName: 'Nguyễn Văn An',
      myRole: 'owner',
      memberCount: 4,
      postCount: 1,
    });
    expect(groups[0]?.members).toHaveLength(4);
    expect(groups[0]!.members![0]).toMatchObject({ userId: ctx.users.an.id, role: 'owner', email: 'an@vohoc.vn' });
    expect(groups[0]!.members!.map((m) => m.email).sort()).toEqual(['an@vohoc.vn', 'duc@vohoc.vn', 'linh@vohoc.vn', 'mod@vohoc.vn']);
    expect(groups[1]).toMatchObject({ myRole: 'member', ownerId: ctx.users.linh.id, memberCount: 2, postCount: 0 });

    // linh sở hữu g2 nên g2 đứng trước
    const linhGroups = await listGroupsForUser(ctx.db, ctx.users.linh.id);
    expect(linhGroups.map((g) => [g.id, g.myRole])).toEqual([
      [g2, 'owner'],
      [g1, 'member'],
    ]);
    // duc, mod chỉ là thành viên g1; ha không thuộc nhóm nào
    expect((await listGroupsForUser(ctx.db, ctx.users.duc.id)).map((g) => [g.id, g.myRole])).toEqual([[g1, 'member']]);
    expect((await listGroupsForUser(ctx.db, ctx.users.mod.id)).map((g) => [g.id, g.myRole])).toEqual([[g1, 'member']]);
    expect(await listGroupsForUser(ctx.db, ctx.users.ha.id)).toEqual([]);
  });

  it('listMyGroupOptions: chỉ trả nhóm user là thành viên, sắp theo tên', async () => {
    const anOpts = await listMyGroupOptions(ctx.db, ctx.users.an.id);
    expect(anOpts.map((g) => g.id).sort()).toEqual([g1, g2].sort());
    expect(anOpts.find((g) => g.id === g1)?.myRole).toBe('owner');
    expect(anOpts.find((g) => g.id === g2)?.myRole).toBe('member');
    expect(await listMyGroupOptions(ctx.db, ctx.users.ha.id)).toEqual([]);
    expect((await listMyGroupOptions(ctx.db, ctx.users.duc.id)).map((g) => g.id)).toEqual([g1]);
  });
});

describe('createGroup / updateGroup — slug duy nhất, chỉ trưởng nhóm được sửa', () => {
  it('tạo nhóm: người tạo là owner + thành viên đầu tiên; trùng tên sinh slug khác nhau', async () => {
    const { group } = await createGroup(
      ctx.db,
      ctx.users.an,
      groupCreateSchema.parse({ name: 'Nhóm ôn xác suất', description: 'Luyện đề xác suất thống kê cuối kỳ.' }),
    );
    anNewGroup = group.id;
    expect(group).toMatchObject({
      name: 'Nhóm ôn xác suất',
      slug: 'nhom-on-xac-suat',
      description: 'Luyện đề xác suất thống kê cuối kỳ.',
      ownerId: ctx.users.an.id,
      ownerName: 'Nguyễn Văn An',
      myRole: 'owner',
      memberCount: 1,
      postCount: 0,
    });
    expect(group.members).toHaveLength(1);
    expect(group.members![0]).toMatchObject({ userId: ctx.users.an.id, role: 'owner', email: 'an@vohoc.vn' });

    const { group: dup } = await createGroup(ctx.db, ctx.users.linh, groupCreateSchema.parse({ name: 'Nhóm ôn xác suất' }));
    linhDupGroup = dup.id;
    expect(dup.slug).toBe('nhom-on-xac-suat-2');
    expect(dup.ownerId).toBe(ctx.users.linh.id);
    expect(dup.description).toBe('');

    // Nhóm mới của an (owner, tạo gần đây) đứng đầu danh sách của an
    const groups = await listGroupsForUser(ctx.db, ctx.users.an.id);
    expect(groups.map((g) => g.id)).toEqual([anNewGroup, g1, g2]);
  });

  it('updateGroup: chỉ owner; cập nhật tên/mô tả, giữ nguyên slug; người khác (kể cả mod) 403', async () => {
    await expectAppError(
      () => updateGroup(ctx.db, anNewGroup, ctx.users.linh, groupUpdateSchema.parse({ name: 'Chiếm nhóm' })),
      'FORBIDDEN',
      403,
    );
    await expectAppError(
      () => updateGroup(ctx.db, anNewGroup, ctx.users.mod, groupUpdateSchema.parse({ name: 'Mod sửa nhóm' })),
      'FORBIDDEN',
      403,
    );
    await expectAppError(
      () => updateGroup(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, groupUpdateSchema.parse({ name: 'Không tồn tại' })),
      'NOT_FOUND',
      404,
    );

    const { group } = await updateGroup(
      ctx.db,
      anNewGroup,
      ctx.users.an,
      groupUpdateSchema.parse({ name: 'Nhóm ôn xác suất – HK1', description: 'Lịch học tối thứ 3, 5.' }),
    );
    expect(group).toMatchObject({
      id: anNewGroup,
      name: 'Nhóm ôn xác suất – HK1',
      slug: 'nhom-on-xac-suat',
      description: 'Lịch học tối thứ 3, 5.',
      myRole: 'owner',
    });
  });
});

describe('addGroupMember / removeGroupMember — quản lý thành viên theo email', () => {
  it('owner thêm thành viên bằng email (không phân biệt hoa thường); trùng → 409 ALREADY_MEMBER; email lạ → 404', async () => {
    await expectAppError(() => addGroupMember(ctx.db, anNewGroup, ctx.users.linh, 'ha@vohoc.vn'), 'FORBIDDEN', 403);
    await expectAppError(() => addGroupMember(ctx.db, anNewGroup, ctx.users.an, 'khong-ton-tai@vohoc.vn'), 'NOT_FOUND', 404);
    await expectAppError(
      () => addGroupMember(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, 'ha@vohoc.vn'),
      'NOT_FOUND',
      404,
    );

    const { member } = await addGroupMember(ctx.db, anNewGroup, ctx.users.an, '  HA@VOHOC.VN  ');
    expect(member).toMatchObject({
      userId: ctx.users.ha.id,
      displayName: 'Phạm Thu Hà',
      email: 'ha@vohoc.vn',
      role: 'member',
    });
    expect(member.joinedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await expectAppError(() => addGroupMember(ctx.db, anNewGroup, ctx.users.an, 'ha@vohoc.vn'), 'ALREADY_MEMBER', 409);

    const haGroups = await listGroupsForUser(ctx.db, ctx.users.ha.id);
    expect(haGroups.map((g) => [g.id, g.myRole])).toEqual([[anNewGroup, 'member']]);
    expect((await listMyGroupOptions(ctx.db, ctx.users.ha.id)).map((g) => g.id)).toEqual([anNewGroup]);
  });

  it('owner không thể tự xóa mình (403 CANNOT_REMOVE_OWNER); xóa thành viên khác thành công; không phải thành viên → 404', async () => {
    await expectAppError(
      () => removeGroupMember(ctx.db, anNewGroup, ctx.users.an, ctx.users.an.id),
      'CANNOT_REMOVE_OWNER',
      403,
    );
    await expectAppError(() => removeGroupMember(ctx.db, anNewGroup, ctx.users.linh, ctx.users.ha.id), 'FORBIDDEN', 403);
    // duc không thuộc nhóm mới
    await expectAppError(() => removeGroupMember(ctx.db, anNewGroup, ctx.users.an, ctx.users.duc.id), 'NOT_FOUND', 404);
    await expectAppError(
      () => removeGroupMember(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, ctx.users.ha.id),
      'NOT_FOUND',
      404,
    );

    expect(await removeGroupMember(ctx.db, anNewGroup, ctx.users.an, ctx.users.ha.id)).toEqual({ ok: true });
    expect(await listGroupsForUser(ctx.db, ctx.users.ha.id)).toEqual([]);
    const fresh = (await listGroupsForUser(ctx.db, ctx.users.an.id)).find((g) => g.id === anNewGroup);
    expect(fresh?.memberCount).toBe(1);

    // Thành viên bị xóa không còn đăng được bài vào nhóm
    await expectAppError(
      () =>
        createPost(
          ctx.db,
          ctx.users.ha,
          postCreateSchema.parse({
            title: 'Bài gửi vào nhóm đã bị mời ra',
            bodyMd: 'Nội dung thử nghiệm quyền nhóm.',
            subjectId: gtId,
            type: 'problem',
            visibility: 'group',
            groupId: anNewGroup,
          }),
        ),
      'FORBIDDEN',
      403,
    );
  });
});

describe('deleteGroup — chỉ owner; xóa nhóm kéo theo bài nhóm & thành viên (cascade)', () => {
  it('xóa nhóm có bài: bài trong nhóm bị xóa theo, thành viên bị gỡ; người khác không xóa được', async () => {
    // Thêm bài công khai trong nhóm mới để kiểm tra cascade
    const { post } = await createPost(
      ctx.db,
      ctx.users.an,
      postCreateSchema.parse({
        title: 'Đề xác suất nội bộ nhóm mới',
        bodyMd: 'Đề ôn tập nội bộ cho nhóm xác suất.',
        subjectId: gtId,
        type: 'exam',
        visibility: 'group',
        groupId: anNewGroup,
        examType: 'final',
      }),
    );
    expect(post).toMatchObject({ status: 'published', visibility: 'group', pending: false });
    const detail = await getPostDetail(ctx.db, post.id, ctx.users.an);
    expect(detail?.group?.id).toBe(anNewGroup);
    expect(await getPostDetail(ctx.db, post.id, ctx.users.ha)).toBeNull();
    // Khách không thấy bài nhóm
    expect((await listPosts(ctx.db, { pageSize: 24 }, null)).items.map((p) => p.id)).not.toContain(post.id);

    // Thêm thành viên khác vào nhóm trước khi xóa
    await addGroupMember(ctx.db, anNewGroup, ctx.users.an, 'duc@vohoc.vn');
    expect((await listGroupsForUser(ctx.db, ctx.users.duc.id)).map((g) => g.id)).toContain(anNewGroup);

    await expectAppError(() => deleteGroup(ctx.db, anNewGroup, ctx.users.linh), 'FORBIDDEN', 403);
    await expectAppError(() => deleteGroup(ctx.db, anNewGroup, ctx.users.mod), 'FORBIDDEN', 403);
    await expectAppError(
      () => deleteGroup(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an),
      'NOT_FOUND',
      404,
    );

    expect(await deleteGroup(ctx.db, anNewGroup, ctx.users.an)).toEqual({ ok: true });
    const [gRow] = await ctx.db.query('SELECT 1 FROM groups WHERE id = $1', [anNewGroup]);
    expect(gRow).toBeUndefined();
    const members = await ctx.db.query('SELECT 1 FROM group_members WHERE group_id = $1', [anNewGroup]);
    expect(members).toHaveLength(0);
    const [pRow] = await ctx.db.query('SELECT 1 FROM posts WHERE id = $1', [post.id]);
    expect(pRow).toBeUndefined();
    expect(await getPostDetail(ctx.db, post.id, ctx.users.an)).toBeNull();
    expect((await listGroupsForUser(ctx.db, ctx.users.duc.id)).map((g) => g.id)).not.toContain(anNewGroup);
    expect(await listGroupsForUser(ctx.db, ctx.users.an.id)).toHaveLength(2);
  });

  it('owner xóa nhóm trùng tên của linh', async () => {
    expect(await deleteGroup(ctx.db, linhDupGroup, ctx.users.linh)).toEqual({ ok: true });
    expect((await listGroupsForUser(ctx.db, ctx.users.linh.id)).map((g) => g.id)).toEqual([g2, g1]);
  });
});

describe('quản trị: getAdminData & updateUserRole', () => {
  it('getAdminData: thống kê toàn hệ thống, danh sách người dùng (admin → mod → user), môn học kèm chương', async () => {
    const data = await getAdminData(ctx.db);
    expect(data.stats).toEqual({ users: 6, posts: 13, solutions: 15, pendingPosts: 2, openReports: 2 });
    expect(data.subjects).toHaveLength(5);
    const gt = data.subjects.find((s) => s.slug === 'giai-tich-1')!;
    expect(gt.name).toBe('Giải tích 1');
    expect(Array.isArray(gt.chapters)).toBe(true);
    expect(gt.chapters.length).toBeGreaterThanOrEqual(3); // listSubjectsWithChapters trả kèm chapters

    expect(data.users).toHaveLength(6);
    expect(data.users[0]).toMatchObject({ email: 'admin@vohoc.vn', role: 'admin' });
    expect(data.users[1]).toMatchObject({ email: 'mod@vohoc.vn', role: 'moderator' });
    expect(data.users.slice(2).every((u) => u.role === 'user')).toBe(true);

    const an = data.users.find((u) => u.id === ctx.users.an.id)!;
    expect(an).toMatchObject({ email: 'an@vohoc.vn', displayName: 'Nguyễn Văn An', role: 'user', postCount: 3, solutionCount: 5 });
    const duc = data.users.find((u) => u.id === ctx.users.duc.id)!;
    expect(duc).toMatchObject({ email: 'duc@vohoc.vn', postCount: 1, solutionCount: 0 });
    expect(duc.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Khớp với số liệu thật trong DB
    const [row] = await ctx.db.query<{ users: number; posts: number }>(
      `SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM posts) AS posts`,
    );
    expect(row).toEqual({ users: data.stats.users, posts: data.stats.posts });
  });

  it('updateUserRole: admin đổi vai trò user → moderator → user, ghi log change_role; đổi cùng vai trò không ghi thêm log', async () => {
    const promoted = await updateUserRole(ctx.db, ctx.users.admin, ctx.users.ha.id, 'moderator');
    expect(promoted.user).toMatchObject({
      id: ctx.users.ha.id,
      email: 'ha@vohoc.vn',
      role: 'moderator',
      postCount: 1,
      solutionCount: 1,
    });
    const [dbRow] = await ctx.db.query<{ role: string }>('SELECT role FROM users WHERE id = $1', [ctx.users.ha.id]);
    expect(dbRow?.role).toBe('moderator');

    let logs = await changeRoleLogs(ctx.users.ha.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({
      action: 'change_role',
      note: 'Đổi vai trò user → moderator',
      moderatorId: ctx.users.admin.id,
      targetType: 'user',
    });

    // Đặt lại cùng vai trò → không ghi log mới
    const same = await updateUserRole(ctx.db, ctx.users.admin, ctx.users.ha.id, 'moderator');
    expect(same.user.role).toBe('moderator');
    expect(await changeRoleLogs(ctx.users.ha.id)).toHaveLength(1);

    // Hạ quyền về user
    const demoted = await updateUserRole(ctx.db, ctx.users.admin, ctx.users.ha.id, 'user');
    expect(demoted.user.role).toBe('user');
    logs = await changeRoleLogs(ctx.users.ha.id);
    expect(logs).toHaveLength(2);
    expect(logs[1]?.note).toBe('Đổi vai trò moderator → user');

    // getAdminData phản ánh vai trò mới
    const data = await getAdminData(ctx.db);
    expect(data.users.find((u) => u.id === ctx.users.ha.id)?.role).toBe('user');
  });

  it('admin không thể tự hạ quyền mình (409 CANNOT_DEMOTE_SELF); tự đặt lại admin hợp lệ; target không tồn tại 404', async () => {
    for (const role of ['user', 'moderator'] as const) {
      await expectAppError(() => updateUserRole(ctx.db, ctx.users.admin, ctx.users.admin.id, role), 'CANNOT_DEMOTE_SELF', 409);
    }
    const self = await updateUserRole(ctx.db, ctx.users.admin, ctx.users.admin.id, 'admin');
    expect(self.user).toMatchObject({ id: ctx.users.admin.id, role: 'admin' });
    expect(await changeRoleLogs(ctx.users.admin.id)).toHaveLength(0);

    await expectAppError(
      () => updateUserRole(ctx.db, ctx.users.admin, '00000000-0000-4000-8000-000000000000', 'moderator'),
      'NOT_FOUND',
      404,
    );
  });

  it('log đổi vai trò xuất hiện trong listModerationLogs với tên admin', async () => {
    const logs = await listModerationLogs(ctx.db, 5);
    expect(logs[0]).toMatchObject({ action: 'change_role', targetType: 'user', targetId: ctx.users.ha.id });
    expect(logs[0]?.moderatorName).toBeTruthy();
    expect(logs[0]?.note).toContain('→');
  });
});
