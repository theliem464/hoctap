import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  createSolution,
  deleteSolution,
  getSolutionById,
  getSolutionVersions,
  listSolutions,
  setSolutionPinned,
  toggleSolutionVote,
  updateSolution,
} from '@/lib/services/solutions';
import { createPost, getPostDetail, getPostVersions } from '@/lib/services/posts';
import { postCreateSchema, solutionCreateSchema, solutionUpdateSchema } from '@/lib/validation';
import { listSubjectsWithChapters } from '@/lib/services/subjects';

let ctx: TestContext;
let p1: string; // Đề thi giữa kỳ Giải tích 1 – của mod
let p3: string; // Tích phân từng phần – của an
let p6: string; // Đề giữa kỳ Đại số tuyến tính – của linh
let p8: string; // Quy hoạch động – của an
let p10: string; // Bài nhóm K65 – của linh
let p11: string; // Ghi chú riêng tư – của an
let p12: string; // Bài pending – của duc
let s1: string; // mod, pinned, 5 votes
let s2: string; // linh, 4 votes
let s3: string; // an, 3 votes
let s4: string; // linh, pinned, 4 votes (p3)
let s5: string; // an, 2 votes (p3)
let s9: string; // linh, pinned, 4 votes (p6)
let s10: string; // an, 3 votes (p6)
let s15: string; // an, pinned, 2 votes (p10 nhóm)
let subjectId: string;

async function postIdByTitle(title: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>('SELECT id FROM posts WHERE title = $1', [title]);
  if (!row) throw new Error(`Không tìm thấy bài: ${title}`);
  return row.id;
}

async function solutionIdByTitle(title: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>('SELECT id FROM solutions WHERE title = $1', [title]);
  if (!row) throw new Error(`Không tìm thấy lời giải: ${title}`);
  return row.id;
}

async function countNotifications(where: string, params: unknown[]): Promise<number> {
  const [row] = await ctx.db.query<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM notifications WHERE ${where}`, params);
  return row?.cnt ?? 0;
}

function solInput(bodyMd: string, title?: string) {
  return solutionCreateSchema.parse({ title, bodyMd });
}

beforeAll(async () => {
  ctx = await setupTestDb();
  p1 = await postIdByTitle('Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026');
  p3 = await postIdByTitle('Tích phân từng phần – bộ 5 bài tự luyện có đáp án');
  p6 = await postIdByTitle('Đề giữa kỳ Đại số tuyến tính – HK1 2025–2026');
  p8 = await postIdByTitle('Quy hoạch động: Bài toán cái túi 0/1 từ con số 0');
  p10 = await postIdByTitle('Nhóm K65 – Đề ôn tập giữa kỳ (nội bộ lớp)');
  p11 = await postIdByTitle('Ghi chú cá nhân: 6 lỗi sai thường gặp khi tính giới hạn');
  p12 = await postIdByTitle('Đề cương ôn tập Giải tích 1 – bản cập nhật 2026');
  s1 = await solutionIdByTitle('Đáp án chuẩn – đầy đủ 4 câu');
  s2 = await solutionIdByTitle('Bài làm của mình (câu 1, 3, 4)');
  s3 = await solutionIdByTitle('Câu 1b và câu 2 theo hướng đạo hàm');
  s4 = await solutionIdByTitle('Đáp án đầy đủ 5 bài + nhận xét nhanh');
  s5 = await solutionIdByTitle('Góp thêm cách làm bài 3, 4, 5');
  s9 = await solutionIdByTitle('Đáp án tham khảo đầy đủ 4 câu');
  s10 = await solutionIdByTitle('Cách giải gọn câu 3 và câu 4');
  s15 = await solutionIdByTitle('Bài giải nội bộ nhóm K65');
  const subjects = await listSubjectsWithChapters(ctx.db);
  subjectId = subjects.find((s) => s.slug === 'giai-tich-1')!.id;
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('listSolutions — quan hệ 1-N, sắp xếp ghim → upvote → mới nhất', () => {
  it('bài p1 có 3 lời giải, đáp án ghim đứng đầu, sau đó theo vote_count giảm dần', async () => {
    const list = await listSolutions(ctx.db, p1, null);
    expect(list.map((s) => s.id)).toEqual([s1, s2, s3]);
    expect(list[0]).toMatchObject({ isPinned: true, voteCount: 5, postId: p1, status: 'published' });
    expect(list[1]).toMatchObject({ isPinned: false, voteCount: 4 });
    expect(list[2]).toMatchObject({ isPinned: false, voteCount: 3 });
    expect(list.every((s) => s.viewerHasVoted === false)).toBe(true);
    expect(list[0]?.pinnedByName).toBeTruthy();
  });

  it('viewerHasVoted phản ánh đúng phiếu của viewer', async () => {
    const asAn = await listSolutions(ctx.db, p1, ctx.users.an);
    expect(asAn.map((s) => [s.id, s.viewerHasVoted])).toEqual([
      [s1, true],
      [s2, true],
      [s3, false], // an là tác giả s3, không tự vote
    ]);
    const asMod = await listSolutions(ctx.db, p1, ctx.users.mod);
    expect(asMod.map((s) => s.viewerHasVoted)).toEqual([false, true, true]);
  });

  it('p3 có 2 lời giải, s4 (ghim, 4 vote) trước s5 (2 vote)', async () => {
    const list = await listSolutions(ctx.db, p3, null);
    expect(list.map((s) => s.id)).toEqual([s4, s5]);
    expect(list[0]).toMatchObject({ isPinned: true, voteCount: 4, version: 2 }); // s4 đã có 2 version trong seed
  });

  it('bài không có lời giải trả mảng rỗng; getSolutionById trả null với id không tồn tại', async () => {
    const noSol = await postIdByTitle('Giới hạn hàm số: 12 dạng bài và cách chọn hướng giải');
    expect(await listSolutions(ctx.db, noSol, null)).toEqual([]);
    expect(await getSolutionById(ctx.db, '00000000-0000-4000-8000-000000000000', null)).toBeNull();
  });
});

describe('createSolution — nộp lời giải, tăng solution_count, thông báo tác giả + người bookmark', () => {
  it('user nộp lời giải mới dưới bài đã published: tạo v1, cập nhật solution_count, notify khử trùng & trừ người nộp', async () => {
    const before = await getPostDetail(ctx.db, p1, null);
    expect(before?.solutionCount).toBe(3);

    const { solution } = await createSolution(
      ctx.db,
      p1,
      ctx.users.duc,
      solInput('Lời giải của Đức cho câu 2: dùng định nghĩa giới hạn và khai triển Taylor.', 'Bài làm câu 2 của Đức'),
    );
    expect(solution).toMatchObject({
      postId: p1,
      title: 'Bài làm câu 2 của Đức',
      status: 'published',
      isPinned: false,
      pinnedAt: null,
      voteCount: 0,
      commentCount: 0,
      version: 1,
      attachments: [],
      viewerHasVoted: false,
    });
    expect(solution.author).toMatchObject({ id: ctx.users.duc.id, email: 'duc@vohoc.vn', role: 'user' });

    expect((await getPostDetail(ctx.db, p1, null))?.solutionCount).toBe(4);
    const list = await listSolutions(ctx.db, p1, null);
    expect(list).toHaveLength(4);
    expect(list[0]?.id).toBe(s1); // vẫn đứng đầu vì ghim + nhiều vote
    expect(list.find((s) => s.id === solution.id)?.version).toBe(1);

    // Người nhận thông báo: tác giả bài (mod) + người bookmark p1 (an, linh) — không gồm người nộp (duc)
    const rows = await ctx.db.query<{ userId: string; type: string }>(
      `SELECT user_id AS "userId", type FROM notifications WHERE solution_id = $1 ORDER BY user_id`,
      [solution.id],
    );
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.type === 'new_solution')).toBe(true);
    expect(new Set(rows.map((r) => r.userId))).toEqual(new Set([ctx.users.mod.id, ctx.users.an.id, ctx.users.linh.id]));
    expect(rows.some((r) => r.userId === ctx.users.duc.id)).toBe(false);

    // Version v1 được ghi
    const versions = await getSolutionVersions(ctx.db, solution.id, null);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ version: 1, bodyMd: solution.bodyMd, isCurrent: true });
  });

  it('không cho nộp lời giải cho bài chưa duyệt (403 với tác giả bài pending, 404 với người ngoài)', async () => {
    await expectAppError(() => createSolution(ctx.db, p12, ctx.users.duc, solInput('Nộp sớm khi bài còn chờ duyệt.')), 'FORBIDDEN', 403);
    await expectAppError(() => createSolution(ctx.db, p12, ctx.users.an, solInput('Không thấy bài pending.')), 'NOT_FOUND', 404);
    await expectAppError(
      () => createSolution(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, solInput('Bài không tồn tại.')),
      'NOT_FOUND',
      404,
    );
  });

  it('được nộp lời giải cho bài riêng tư của chính mình; người khác không thấy bài nên 404', async () => {
    const own = await createSolution(ctx.db, p11, ctx.users.an, solInput('Tự ghi chú cách giải cho bài riêng tư.', 'Ghi chú lời giải riêng tư'));
    expect(own.solution.postId).toBe(p11);
    await expectAppError(() => createSolution(ctx.db, p11, ctx.users.linh, solInput('Không được phép.')), 'NOT_FOUND', 404);
    expect((await getPostDetail(ctx.db, p11, ctx.users.an))?.solutionCount).toBe(1);

    // Lịch sử version của lời giải thuộc bài riêng tư chỉ chủ bài xem được (kể cả mod/admin)
    await expectAppError(() => getSolutionVersions(ctx.db, own.solution.id, null), 'NOT_FOUND', 404);
    await expectAppError(() => getSolutionVersions(ctx.db, own.solution.id, ctx.users.linh), 'NOT_FOUND', 404);
    await expectAppError(() => getSolutionVersions(ctx.db, own.solution.id, ctx.users.mod), 'NOT_FOUND', 404);
    await expectAppError(() => getSolutionVersions(ctx.db, own.solution.id, ctx.users.admin), 'NOT_FOUND', 404);
    expect(await getSolutionVersions(ctx.db, own.solution.id, ctx.users.an)).toHaveLength(1);
  });
});

describe('toggleSolutionVote — upvote/bỏ upvote, chống tự vote, chống spam thông báo', () => {
  it('duc đã vote sẵn s2: bỏ vote → 3, vote lại → 4; thông báo solution_vote gửi linh đúng 1 lần', async () => {
    const unvote = await toggleSolutionVote(ctx.db, s2, ctx.users.duc);
    expect(unvote).toEqual({ voted: false, voteCount: 3 });
    const vote = await toggleSolutionVote(ctx.db, s2, ctx.users.duc);
    expect(vote).toEqual({ voted: true, voteCount: 4 });
    expect(await countNotifications(`user_id = $1 AND actor_id = $2 AND type = 'solution_vote' AND solution_id = $3`, [ctx.users.linh.id, ctx.users.duc.id, s2])).toBe(1);

    // Bỏ rồi vote lại lần nữa: không tạo thêm thông báo trùng
    await toggleSolutionVote(ctx.db, s2, ctx.users.duc);
    await toggleSolutionVote(ctx.db, s2, ctx.users.duc);
    expect(await countNotifications(`user_id = $1 AND actor_id = $2 AND type = 'solution_vote' AND solution_id = $3`, [ctx.users.linh.id, ctx.users.duc.id, s2])).toBe(1);

    const asDuc = await listSolutions(ctx.db, p1, ctx.users.duc);
    expect(asDuc.find((s) => s.id === s2)).toMatchObject({ voteCount: 4, viewerHasVoted: true });
    expect(asDuc.find((s) => s.id === s2)?.voteCount).toBe(vote.voteCount);
  });

  it('không cho tự upvote lời giải của chính mình (403 SELF_VOTE_NOT_ALLOWED)', async () => {
    await expectAppError(() => toggleSolutionVote(ctx.db, s2, ctx.users.linh), 'SELF_VOTE_NOT_ALLOWED', 403);
    await expectAppError(() => toggleSolutionVote(ctx.db, s3, ctx.users.an), 'SELF_VOTE_NOT_ALLOWED', 403);
    expect(await countNotifications(`actor_id = $1 AND type = 'solution_vote' AND user_id = $1`, [ctx.users.linh.id])).toBe(0);
  });

  it('lời giải không tồn tại → 404', async () => {
    await expectAppError(
      () => toggleSolutionVote(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an),
      'NOT_FOUND',
      404,
    );
  });
});

describe('setSolutionPinned — chủ bài/mod/admin ghim đáp án chuẩn, có log + thông báo', () => {
  it('người không phải chủ bài/mod (kể cả tác giả lời giải) không được ghim → 403', async () => {
    await expectAppError(() => setSolutionPinned(ctx.db, s2, ctx.users.an, true), 'FORBIDDEN', 403);
    await expectAppError(() => setSolutionPinned(ctx.db, s2, ctx.users.linh, true), 'FORBIDDEN', 403);
    await expectAppError(
      () => setSolutionPinned(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.mod, true),
      'NOT_FOUND',
      404,
    );
  });

  it('mod (đồng thời là chủ bài p1) ghim s2 → đứng sau s1 (cùng ghim, ít vote hơn), notify linh 1 lần, ghi log', async () => {
    const res = await setSolutionPinned(ctx.db, s2, ctx.users.mod, true);
    expect(res.pinned).toBe(true);
    expect(res.pinnedAt).toBeTruthy();

    const list = await listSolutions(ctx.db, p1, null);
    expect(list.filter((s) => s.isPinned).map((s) => s.id)).toEqual([s1, s2]);
    expect(list[1]).toMatchObject({ id: s2, isPinned: true, voteCount: 4, pinnedByName: expect.any(String) });

    const noteCount = () =>
      countNotifications(`user_id = $1 AND actor_id = $2 AND type = 'solution_pinned' AND solution_id = $3`, [
        ctx.users.linh.id,
        ctx.users.mod.id,
        s2,
      ]);
    expect(await noteCount()).toBe(1);

    const logs = await ctx.db.query<{ action: string }>(
      `SELECT action FROM moderation_logs WHERE target_id = $1 AND target_type = 'solution' ORDER BY created_at`,
      [s2],
    );
    expect(logs.map((l) => l.action)).toEqual(['pin_solution']);

    // Bỏ ghim (admin cũng có quyền) rồi ghim lại: không nhân đôi thông báo
    const unpin = await setSolutionPinned(ctx.db, s2, ctx.users.admin, false);
    expect(unpin).toEqual({ pinned: false, pinnedAt: null });
    expect((await listSolutions(ctx.db, p1, null)).find((s) => s.id === s2)?.isPinned).toBe(false);

    await setSolutionPinned(ctx.db, s2, ctx.users.mod, true);
    expect(await noteCount()).toBe(1);
    const allLogs = await ctx.db.query<{ action: string }>(
      `SELECT action FROM moderation_logs WHERE target_id = $1 AND target_type = 'solution' ORDER BY created_at`,
      [s2],
    );
    expect(allLogs.map((l) => l.action)).toEqual(['pin_solution', 'unpin_solution', 'pin_solution']);

    // Dọn trạng thái: bỏ ghim s2 để các test sau dễ đối chiếu
    await setSolutionPinned(ctx.db, s2, ctx.users.mod, false);
  });

  it('chủ bài (không phải mod) được ghim lời giải của người khác: linh ghim s10 dưới bài p6 của mình', async () => {
    await expectAppError(() => setSolutionPinned(ctx.db, s10, ctx.users.duc, true), 'FORBIDDEN', 403);
    const res = await setSolutionPinned(ctx.db, s10, ctx.users.linh, true);
    expect(res.pinned).toBe(true);
    const list = await listSolutions(ctx.db, p6, null);
    expect(list.map((s) => [s.id, s.isPinned])).toEqual([
      [s9, true],
      [s10, true],
    ]);
    expect(
      await countNotifications(`user_id = $1 AND actor_id = $2 AND type = 'solution_pinned' AND solution_id = $3`, [
        ctx.users.an.id,
        ctx.users.linh.id,
        s10,
      ]),
    ).toBe(1);
  });
});

describe('updateSolution — chỉ tác giả, mỗi lần đổi nội dung tăng version', () => {
  it('chặn người khác sửa (kể cả chủ bài/mod) và lời giải không tồn tại', async () => {
    await expectAppError(() => updateSolution(ctx.db, s4, ctx.users.an, solutionUpdateSchema.parse({ bodyMd: 'Sửa hộ.' })), 'FORBIDDEN', 403);
    await expectAppError(() => updateSolution(ctx.db, s4, ctx.users.mod, solutionUpdateSchema.parse({ bodyMd: 'Mod sửa hộ.' })), 'FORBIDDEN', 403);
    await expectAppError(
      () => updateSolution(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.linh, solutionUpdateSchema.parse({ bodyMd: 'x' })),
      'NOT_FOUND',
      404,
    );
  });

  it('linh sửa s4 (đang v2): đổi nội dung → v3; giữ nguyên nội dung → không tăng; đổi tiêu đề → v4', async () => {
    const newBody = 'Bản cập nhật: bổ sung lời giải bài 5 chi tiết theo từng bước.';
    const res = await updateSolution(ctx.db, s4, ctx.users.linh, solutionUpdateSchema.parse({ bodyMd: newBody, editNote: 'Chi tiết bài 5' }));
    expect(res.solution).toMatchObject({ version: 3, bodyMd: newBody, title: 'Đáp án đầy đủ 5 bài + nhận xét nhanh' });
    expect(res.solution.updatedAt).toBeTruthy();

    const same = await updateSolution(ctx.db, s4, ctx.users.linh, solutionUpdateSchema.parse({ bodyMd: newBody }));
    expect(same.solution.version).toBe(3);

    const retitled = await updateSolution(ctx.db, s4, ctx.users.linh, solutionUpdateSchema.parse({ title: 'Đáp án đầy đủ 5 bài (đã chỉnh sửa)' }));
    expect(retitled.solution.version).toBe(4);
    expect(retitled.solution.title).toBe('Đáp án đầy đủ 5 bài (đã chỉnh sửa)');

    const versions = await getSolutionVersions(ctx.db, s4, null);
    expect(versions.map((v) => v.version)).toEqual([4, 3, 2, 1]);
    expect(versions[0]).toMatchObject({ isCurrent: true, title: 'Đáp án đầy đủ 5 bài (đã chỉnh sửa)', bodyMd: newBody });
    expect(versions[1]?.isCurrent).toBe(false);
    expect(versions[2]).toMatchObject({ version: 2, title: 'Đáp án đầy đủ 5 bài + nhận xét nhanh' });
    expect(versions[0]?.editorName).toBeTruthy();
  });

  it('lời giải trong bài nhóm: chỉ tác giả sửa được; người ngoài nhóm không xem được lịch sử', async () => {
    await expectAppError(() => updateSolution(ctx.db, s15, ctx.users.linh, solutionUpdateSchema.parse({ bodyMd: 'Sửa hộ.' })), 'FORBIDDEN', 403);
    const ok = await updateSolution(ctx.db, s15, ctx.users.an, solutionUpdateSchema.parse({ bodyMd: 'Bài giải nội bộ nhóm K65 (bổ sung câu 3).' }));
    expect(ok.solution.version).toBe(2);
    expect(await getSolutionVersions(ctx.db, s15, ctx.users.linh)).toHaveLength(2); // linh là thành viên nhóm
    await expectAppError(() => getSolutionVersions(ctx.db, s15, null), 'NOT_FOUND', 404);
    await expectAppError(() => getSolutionVersions(ctx.db, s15, ctx.users.ha), 'NOT_FOUND', 404);
  });
});

describe('deleteSolution — ẩn mềm, quyền tác giả/mod, cập nhật solution_count, log & thông báo', () => {
  it('người khác không được xóa lời giải của người khác (403); lời giải không tồn tại 404', async () => {
    await expectAppError(() => deleteSolution(ctx.db, s5, ctx.users.duc), 'FORBIDDEN', 403);
    await expectAppError(
      () => deleteSolution(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.mod),
      'NOT_FOUND',
      404,
    );
  });

  it('tác giả tự xóa s5: ẩn khỏi danh sách, giảm solution_count, không ghi log mod; xóa lại idempotent', async () => {
    expect((await getPostDetail(ctx.db, p3, null))?.solutionCount).toBe(2);
    const res = await deleteSolution(ctx.db, s5, ctx.users.an);
    expect(res).toEqual({ ok: true });

    expect((await listSolutions(ctx.db, p3, null)).map((s) => s.id)).toEqual([s4]);
    expect((await getPostDetail(ctx.db, p3, null))?.solutionCount).toBe(1);
    expect(await getSolutionById(ctx.db, s5, null)).toBeNull();
    const [row] = await ctx.db.query<{ status: string }>('SELECT status FROM solutions WHERE id = $1', [s5]);
    expect(row?.status).toBe('hidden');

    // Không ghi log/thông báo kiểm duyệt khi tác giả tự xóa
    expect(await countNotifications(`solution_id = $1 AND type = 'system'`, [s5])).toBe(0);
    const logs = await ctx.db.query(`SELECT 1 FROM moderation_logs WHERE target_id = $1 AND action = 'hide_solution'`, [s5]);
    expect(logs).toHaveLength(0);

    // Xóa lần 2 vẫn ok, không lỗi
    expect(await deleteSolution(ctx.db, s5, ctx.users.an)).toEqual({ ok: true });
    // Lời giải đã ẩn không thể ghim / vote / sửa
    await expectAppError(() => setSolutionPinned(ctx.db, s5, ctx.users.an, true), 'BAD_REQUEST', 400);
    await expectAppError(() => toggleSolutionVote(ctx.db, s5, ctx.users.duc), 'NOT_FOUND', 404);
    await expectAppError(() => updateSolution(ctx.db, s5, ctx.users.an, solutionUpdateSchema.parse({ bodyMd: 'Sửa khi đã ẩn.' })), 'FORBIDDEN', 403);
    await expectAppError(() => getSolutionVersions(ctx.db, s5, null), 'NOT_FOUND', 404);
    expect(await getSolutionVersions(ctx.db, s5, ctx.users.an)).toHaveLength(1);
  });

  it('mod xóa hộ s4 của linh: ghi log hide_solution, gửi thông báo system cho linh, solution_count về 0', async () => {
    const res = await deleteSolution(ctx.db, s4, ctx.users.mod);
    expect(res).toEqual({ ok: true });
    expect(await listSolutions(ctx.db, p3, null)).toEqual([]);
    expect((await getPostDetail(ctx.db, p3, null))?.solutionCount).toBe(0);

    const logs = await ctx.db.query<{ action: string; targetType: string; targetId: string }>(
      `SELECT action, target_type AS "targetType", target_id AS "targetId" FROM moderation_logs WHERE target_id = $1 AND action = 'hide_solution'`,
      [s4],
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ action: 'hide_solution', targetType: 'solution', targetId: s4 });

    const notif = await ctx.db.query<{ userId: string; type: string; message: string }>(
      `SELECT user_id AS "userId", type, message FROM notifications WHERE solution_id = $1 AND type = 'system'`,
      [s4],
    );
    expect(notif).toHaveLength(1);
    expect(notif[0]).toMatchObject({ userId: ctx.users.linh.id, type: 'system' });
    expect(notif[0]?.message).toContain('Tích phân từng phần');
  });

  it('lịch sử version của lời giải bị ẩn: công khai 404, tác giả/mod/admin xem được, chủ bài thường thì không', async () => {
    await expectAppError(() => getSolutionVersions(ctx.db, s4, null), 'NOT_FOUND', 404);
    await expectAppError(() => getSolutionVersions(ctx.db, s4, ctx.users.an), 'NOT_FOUND', 404); // an là chủ bài p3 nhưng không phải mod/tác giả
    expect(await getSolutionVersions(ctx.db, s4, ctx.users.linh)).toHaveLength(4);
    expect(await getSolutionVersions(ctx.db, s4, ctx.users.mod)).toHaveLength(4);
    expect(await getSolutionVersions(ctx.db, s4, ctx.users.admin)).toHaveLength(4);

    // Thứ tự version giảm dần, isCurrent ở bản mới nhất
    const asMod = await getSolutionVersions(ctx.db, s4, ctx.users.mod);
    expect(asMod.map((v) => v.version)).toEqual([4, 3, 2, 1]);
    expect(asMod.filter((v) => v.isCurrent).map((v) => v.version)).toEqual([4]);
  });
});

export const _seedRefs = () => [p8, subjectId, postCreateSchema, getPostVersions];
