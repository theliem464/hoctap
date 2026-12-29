import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  createReport,
  getModerationData,
  listModerationLogs,
  listOpenReports,
  moderatePost,
  resolveReport,
} from '@/lib/services/moderation';
import { createComment, listCommentsByPost } from '@/lib/services/comments';
import { createSolution, listSolutions } from '@/lib/services/solutions';
import { getPostDetail, listPosts, updatePost } from '@/lib/services/posts';
import { commentCreateSchema, postUpdateSchema, reportSchema, solutionCreateSchema } from '@/lib/validation';

let ctx: TestContext;
let p1: string;
let p2: string;
let p8: string;
let p11: string;
let p12: string;
let p13: string;
let s12: string;
let s13: string;
let c11: string;
let seedSolReport: string;
let seedCommentReport: string;

async function idOf(sql: string, params: unknown[], label: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>(sql, params);
  if (!row) throw new Error(`Không tìm thấy ${label}`);
  return row.id;
}

async function count(sql: string, params: unknown[]): Promise<number> {
  const [row] = await ctx.db.query<{ cnt: number }>(sql, params);
  return row?.cnt ?? 0;
}

function report(targetType: 'post' | 'solution' | 'comment', targetId: string, reason: string, details = '') {
  return reportSchema.parse({ targetType, targetId, reason, details });
}

beforeAll(async () => {
  ctx = await setupTestDb();
  p1 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026'], 'p1');
  p2 = await idOf('SELECT id FROM posts WHERE title = $1', ['Giới hạn hàm số: 12 dạng bài và cách chọn hướng giải'], 'p2');
  p8 = await idOf('SELECT id FROM posts WHERE title = $1', ['Quy hoạch động: Bài toán cái túi 0/1 từ con số 0'], 'p8');
  p11 = await idOf('SELECT id FROM posts WHERE title = $1', ['Ghi chú cá nhân: 6 lỗi sai thường gặp khi tính giới hạn'], 'p11');
  p12 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề cương ôn tập Giải tích 1 – bản cập nhật 2026'], 'p12');
  p13 = await idOf('SELECT id FROM posts WHERE title = $1', ['Tổng hợp file công thức Giải tích 1 cực ngắn cho kỳ thi giữa kỳ'], 'p13');
  s12 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Công thức truy hồi + code Python có truy vết'], 's12');
  s13 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Tối ưu bộ nhớ 1 chiều'], 's13');
  c11 = await idOf(
    `SELECT id FROM comments WHERE post_id = $1 AND author_id = $2 AND solution_id IS NULL AND parent_id IS NULL`,
    [await idOf('SELECT id FROM posts WHERE title = $1', ['Tích phân từng phần – bộ 5 bài tự luyện có đáp án'], 'p3'), ctx.users.duc.id],
    'c11',
  );
  seedSolReport = await idOf(`SELECT id FROM reports WHERE solution_id = $1 AND status = 'open'`, [s13], 'báo cáo s13');
  seedCommentReport = await idOf(`SELECT id FROM reports WHERE comment_id = $1 AND status = 'open'`, [c11], 'báo cáo c11');
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('bảng kiểm duyệt ban đầu (seed)', () => {
  it('getModerationData: 2 bài chờ duyệt, 2 báo cáo mở, 3 log; thông tin báo cáo đầy đủ', async () => {
    const data = await getModerationData(ctx.db);
    expect(data.counts).toEqual({ pendingPosts: 2, openReports: 2, logs: 3 });
    expect(data.pendingPosts.map((p) => p.id)).toEqual([p13, p12]);
    expect(data.pendingPosts.every((p) => p.status === 'pending')).toBe(true);

    expect(data.openReports).toHaveLength(2);
    const solReport = data.openReports.find((r) => r.targetType === 'solution')!;
    expect(solReport).toMatchObject({
      id: seedSolReport,
      targetId: s13,
      targetPostId: p8,
      reason: 'wrong_answer',
      status: 'open',
      targetTitle: 'Tối ưu bộ nhớ 1 chiều',
      targetStatus: 'published',
      reporterName: 'Lê Minh Đức',
      targetAuthorName: 'Trần Thị Linh',
    });
    expect(solReport.details).toContain('bộ nhớ');
    expect(solReport.targetExcerpt).toContain('bộ nhớ');

    const commentReport = data.openReports.find((r) => r.targetType === 'comment')!;
    expect(commentReport).toMatchObject({
      id: seedCommentReport,
      targetId: c11,
      targetPostId: expect.any(String),
      reason: 'spam',
      status: 'open',
      reporterName: 'Trần Thị Linh',
      targetAuthorName: 'Lê Minh Đức',
      targetStatus: 'published',
    });
    expect(commentReport.targetTitle).toBe('Bình luận của Lê Minh Đức');
    expect(commentReport.details).toContain('quảng cáo');

    expect(data.logs.map((l) => l.action)).toEqual(['pin_solution', 'pin_solution', 'approve_post']);
    expect(data.logs[0]).toMatchObject({ moderatorName: 'Minh Anh', targetType: 'solution' });
    expect(data.logs[0]?.note).toBeTruthy();
  });

  it('listModerationLogs tôn trọng limit; listOpenReports mới nhất đứng trước', async () => {
    const logs2 = await listModerationLogs(ctx.db, 2);
    expect(logs2).toHaveLength(2);
    expect(logs2.map((l) => l.action)).toEqual(['pin_solution', 'pin_solution']);
    const reports = await listOpenReports(ctx.db);
    expect(reports).toHaveLength(2);
    // Báo cáo bình luận c11 tạo cách đây 13 giờ (mới hơn báo cáo lời giải s13 cách đây 1 ngày 9 giờ)
    expect(reports[0]?.id).toBe(seedCommentReport);
  });
});

describe('createReport — báo cáo nội dung, chống trùng, kiểm tra target hợp lệ', () => {
  it('báo cáo bài công khai; báo cáo trùng của cùng người khi đang open → 409 ALREADY_REPORTED; người khác báo được', async () => {
    const first = await createReport(ctx.db, ctx.users.an, report('post', p2, 'spam', 'Bài có dấu hiệu quảng cáo trung tâm.'));
    expect(first.reportId).toMatch(/^[0-9a-f-]{36}$/);
    await expectAppError(
      () => createReport(ctx.db, ctx.users.an, report('post', p2, 'other', 'Báo cáo lần 2 cùng nội dung.')),
      'ALREADY_REPORTED',
      409,
    );
    await createReport(ctx.db, ctx.users.duc, report('post', p2, 'copyright', 'Nghi ngờ sao chép đề có bản quyền.'));
    await createReport(ctx.db, ctx.users.ha, report('post', p2, 'spam', 'Nội dung không liên quan.'));
    expect(await count(`SELECT count(*)::int AS cnt FROM reports WHERE post_id = $1 AND status = 'open'`, [p2])).toBe(3);

    // Trùng báo cáo đang mở trong seed (c11 do linh báo) → 409
    await expectAppError(() => createReport(ctx.db, ctx.users.linh, report('comment', c11, 'spam')), 'ALREADY_REPORTED', 409);
  });

  it('không báo cáo được bài chưa duyệt / không được xem / đã bị ẩn / không tồn tại → 404', async () => {
    await expectAppError(() => createReport(ctx.db, ctx.users.duc, report('post', p12, 'spam')), 'NOT_FOUND', 404);
    await expectAppError(() => createReport(ctx.db, ctx.users.an, report('post', p12, 'spam')), 'NOT_FOUND', 404);
    await expectAppError(() => createReport(ctx.db, ctx.users.linh, report('post', p11, 'spam')), 'NOT_FOUND', 404);
    await expectAppError(
      () => createReport(ctx.db, ctx.users.an, report('post', '00000000-0000-4000-8000-000000000000', 'spam')),
      'NOT_FOUND',
      404,
    );
    await expectAppError(
      () => createReport(ctx.db, ctx.users.an, report('solution', '00000000-0000-4000-8000-000000000000', 'wrong_answer')),
      'NOT_FOUND',
      404,
    );
    await expectAppError(
      () => createReport(ctx.db, ctx.users.an, report('comment', '00000000-0000-4000-8000-000000000000', 'abuse')),
      'NOT_FOUND',
      404,
    );
    // Báo cáo trên bài riêng tư của người khác cũng bị chặn như không tồn tại
    const { solution } = await createSolution(
      ctx.db,
      p11,
      ctx.users.an,
      solutionCreateSchema.parse({ title: 'Lời giải riêng', bodyMd: 'Nội dung riêng tư.' }),
    );
    await expectAppError(() => createReport(ctx.db, ctx.users.linh, report('solution', solution.id, 'wrong_answer')), 'NOT_FOUND', 404);
    expect(await count('SELECT count(*)::int AS cnt FROM reports WHERE solution_id = $1', [solution.id])).toBe(0);
  });
});

describe('moderatePost — approve / reject / hide / restore và chuyển trạng thái hợp lệ', () => {
  it('bài không tồn tại → 404', async () => {
    await expectAppError(
      () => moderatePost(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.mod, 'approve'),
      'NOT_FOUND',
      404,
    );
  });

  it('approve p12 (pending của duc): published, published_at được set, notify tác giả, ghi log approve_post', async () => {
    const res = await moderatePost(ctx.db, p12, ctx.users.mod, 'approve', 'Đề cương hữu ích');
    expect(res).toEqual({ ok: true, status: 'published' });
    const [row] = await ctx.db.query<{ status: string; publishedAt: string | null }>(
      'SELECT status, published_at AS "publishedAt" FROM posts WHERE id = $1',
      [p12],
    );
    expect(row?.status).toBe('published');
    expect(row?.publishedAt).not.toBeNull();

    const notif = await ctx.db.query<{ userId: string; type: string; message: string }>(
      `SELECT user_id AS "userId", type, message FROM notifications WHERE post_id = $1 AND type = 'system'`,
      [p12],
    );
    expect(notif).toHaveLength(1);
    expect(notif[0]).toMatchObject({ userId: ctx.users.duc.id, type: 'system' });
    expect(notif[0]?.message).toContain('đã được duyệt');
    expect(notif[0]?.message).toContain('Đề cương ôn tập Giải tích 1');

    const [log] = await ctx.db.query<{ action: string; moderatorId: string; targetType: string }>(
      `SELECT action, moderator_id AS "moderatorId", target_type AS "targetType" FROM moderation_logs
        WHERE target_id = $1 AND action = 'approve_post'`,
      [p12],
    );
    expect(log).toEqual({ action: 'approve_post', moderatorId: ctx.users.mod.id, targetType: 'post' });

    // Không thể approve / reject / restore lặp lại khi đã published
    await expectAppError(() => moderatePost(ctx.db, p12, ctx.users.mod, 'approve'), 'DUPLICATE', 409);
    await expectAppError(() => moderatePost(ctx.db, p12, ctx.users.admin, 'reject', 'Muộn rồi'), 'DUPLICATE', 409);
    await expectAppError(() => moderatePost(ctx.db, p12, ctx.users.mod, 'restore'), 'DUPLICATE', 409);
    expect(await getPostDetail(ctx.db, p12, null)).not.toBeNull();
  });

  it('reject p13 (pending của ha) kèm lý do → rejected; approve bị chặn; restore → published; hide → hidden; restore lần nữa', async () => {
    const rej = await moderatePost(ctx.db, p13, ctx.users.admin, 'reject', 'Thiếu trích dẫn nguồn');
    expect(rej).toEqual({ ok: true, status: 'rejected' });
    expect(await getPostDetail(ctx.db, p13, null)).toBeNull();
    expect((await getPostDetail(ctx.db, p13, ctx.users.ha))?.status).toBe('rejected');
    expect((await getPostDetail(ctx.db, p13, ctx.users.mod))?.status).toBe('rejected');

    const [rejNotif] = await ctx.db.query<{ message: string; userId: string }>(
      `SELECT message, user_id AS "userId" FROM notifications WHERE post_id = $1 AND type = 'system' ORDER BY created_at DESC LIMIT 1`,
      [p13],
    );
    expect(rejNotif?.userId).toBe(ctx.users.ha.id);
    expect(rejNotif?.message).toContain('đã bị từ chối');
    expect(rejNotif?.message).toContain('Thiếu trích dẫn nguồn');

    await expectAppError(() => moderatePost(ctx.db, p13, ctx.users.mod, 'reject', 'Lần 2'), 'DUPLICATE', 409);
    await expectAppError(() => moderatePost(ctx.db, p13, ctx.users.mod, 'approve'), 'DUPLICATE', 409);
    await expectAppError(() => moderatePost(ctx.db, p13, ctx.users.mod, 'hide', 'Ẩn bài bị từ chối'), 'DUPLICATE', 409);

    expect(await moderatePost(ctx.db, p13, ctx.users.mod, 'restore')).toEqual({ ok: true, status: 'published' });
    expect(await getPostDetail(ctx.db, p13, null)).not.toBeNull();
    await expectAppError(() => moderatePost(ctx.db, p13, ctx.users.mod, 'restore'), 'DUPLICATE', 409);

    const hidden = await moderatePost(ctx.db, p13, ctx.users.mod, 'hide', 'Nội dung trùng lặp');
    expect(hidden).toEqual({ ok: true, status: 'hidden' });
    expect(await getPostDetail(ctx.db, p13, null)).toBeNull();
    expect((await getPostDetail(ctx.db, p13, ctx.users.mod))?.status).toBe('hidden');
    await expectAppError(() => moderatePost(ctx.db, p13, ctx.users.mod, 'hide'), 'DUPLICATE', 409);

    const [hideNotif] = await ctx.db.query<{ message: string }>(
      `SELECT message FROM notifications WHERE post_id = $1 AND type = 'system' ORDER BY created_at DESC LIMIT 1`,
      [p13],
    );
    expect(hideNotif?.message).toContain('đã bị ẩn');
    expect(hideNotif?.message).toContain('Nội dung trùng lặp');

    expect(await moderatePost(ctx.db, p13, ctx.users.admin, 'restore')).toEqual({ ok: true, status: 'published' });
    expect(await getPostDetail(ctx.db, p13, null)).not.toBeNull();

    const actions = await ctx.db.query<{ action: string }>(
      `SELECT action FROM moderation_logs WHERE target_id = $1 AND target_type = 'post' ORDER BY created_at`,
      [p13],
    );
    expect(actions.map((a) => a.action)).toEqual(['reject_post', 'restore_post', 'hide_post', 'restore_post']);
  });

  it('hàng chờ duyệt trống sau khi xử lý cả 2 bài seed', async () => {
    const data = await getModerationData(ctx.db);
    expect(data.counts.pendingPosts).toBe(0);
    expect(data.pendingPosts).toEqual([]);
  });

  it('ẩn bài đã published (p13) rồi tác giả sửa → vẫn hidden; mod khôi phục bằng restore', async () => {
    await moderatePost(ctx.db, p13, ctx.users.mod, 'hide', 'Tạm ẩn để rà soát');
    expect(await count(`SELECT count(*)::int AS cnt FROM posts WHERE id = $1 AND status = 'hidden'`, [p13])).toBe(1);
    const edited = await updatePost(
      ctx.db,
      p13,
      ctx.users.ha,
      postUpdateSchema.parse({ bodyMd: 'Bổ sung ví dụ minh họa cho bảng công thức.' }),
    );
    expect(edited.status).toBe('hidden');
    expect(await getPostDetail(ctx.db, p13, null)).toBeNull();
    await moderatePost(ctx.db, p13, ctx.users.mod, 'restore');
    expect(await count(`SELECT count(*)::int AS cnt FROM posts WHERE id = $1 AND status = 'published'`, [p13])).toBe(1);
  });
});

describe('resolveReport — hide_target ẩn nội dung & đóng mọi báo cáo cùng target; dismiss bỏ qua', () => {
  it('hide_target báo cáo lời giải s13: ẩn lời giải, giảm solution_count, notify tác giả + người báo cáo, ghi log', async () => {
    expect((await listSolutions(ctx.db, p8, null)).map((s) => s.id)).toEqual([s12, s13]);
    const res = await resolveReport(ctx.db, seedSolReport, ctx.users.mod, 'hide_target', 'Lời giải sai kiến thức');
    expect(res).toEqual({ ok: true, status: 'resolved' });

    const [sol] = await ctx.db.query<{ status: string }>('SELECT status FROM solutions WHERE id = $1', [s13]);
    expect(sol?.status).toBe('hidden');
    expect((await listSolutions(ctx.db, p8, null)).map((s) => s.id)).toEqual([s12]);
    expect((await getPostDetail(ctx.db, p8, null))?.solutionCount).toBe(1);

    const [reportRow] = await ctx.db.query<{ status: string; resolutionNote: string; resolvedBy: string }>(
      'SELECT status, resolution_note AS "resolutionNote", resolved_by AS "resolvedBy" FROM reports WHERE id = $1',
      [seedSolReport],
    );
    expect(reportRow).toEqual({ status: 'resolved', resolutionNote: 'Lời giải sai kiến thức', resolvedBy: ctx.users.mod.id });

    // Tác giả lời giải (linh) nhận thông báo system
    const authorNotif = await ctx.db.query<{ type: string; message: string }>(
      `SELECT type, message FROM notifications WHERE user_id = $1 AND solution_id = $2 AND type = 'system'`,
      [ctx.users.linh.id, s13],
    );
    expect(authorNotif).toHaveLength(1);
    expect(authorNotif[0]?.message).toContain('Lời giải sai / gây nhầm lẫn');

    // Người báo cáo (duc) nhận report_update
    const reporterNotif = await ctx.db.query<{ type: string; message: string }>(
      `SELECT type, message FROM notifications WHERE user_id = $1 AND type = 'report_update' AND message LIKE '%Lời giải sai%'`,
      [ctx.users.duc.id],
    );
    expect(reporterNotif).toHaveLength(1);
    expect(reporterNotif[0]?.message).toContain('đã được xử lý');

    const [log] = await ctx.db.query<{ action: string; targetType: string; targetId: string; note: string }>(
      `SELECT action, target_type AS "targetType", target_id AS "targetId", note FROM moderation_logs WHERE target_id = $1`,
      [s13],
    );
    expect(log).toEqual({ action: 'hide_solution', targetType: 'solution', targetId: s13, note: 'Lời giải sai kiến thức' });

    // Không xử lý lại được báo cáo đã resolved
    await expectAppError(() => resolveReport(ctx.db, seedSolReport, ctx.users.mod, 'dismiss'), 'DUPLICATE', 409);
    await expectAppError(
      () => resolveReport(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.mod, 'dismiss'),
      'NOT_FOUND',
      404,
    );
  });

  it('nhiều báo cáo mở trên cùng một bình luận: hide_target ẩn bình luận, đóng TẤT CẢ báo cáo, báo cho đủ mọi người', async () => {
    expect((await listCommentsByPost(ctx.db, p8, null)).bySolution[s12]?.map((c) => c.id)).toHaveLength(1); // c9
    const { comment } = await createComment(
      ctx.db,
      p8,
      ctx.users.an,
      commentCreateSchema.parse({ bodyMd: 'Bình luận bị nhiều người báo cáo.', solutionId: s12 }),
    );
    const [cntRow] = await ctx.db.query<{ commentCount: number }>('SELECT comment_count AS "commentCount" FROM solutions WHERE id = $1', [s12]);
    expect(cntRow?.commentCount).toBe(2);

    const rLinh = await createReport(ctx.db, ctx.users.linh, report('comment', comment.id, 'spam'));
    const rDuc = await createReport(ctx.db, ctx.users.duc, report('comment', comment.id, 'abuse'));
    const rHa = await createReport(ctx.db, ctx.users.ha, report('comment', comment.id, 'abuse', 'Ngôn từ không phù hợp.'));

    const res = await resolveReport(ctx.db, rLinh.reportId, ctx.users.mod, 'hide_target');
    expect(res.status).toBe('resolved');

    const [cm] = await ctx.db.query<{ status: string }>('SELECT status FROM comments WHERE id = $1', [comment.id]);
    expect(cm?.status).toBe('hidden');
    const [cntAfter] = await ctx.db.query<{ commentCount: number }>('SELECT comment_count AS "commentCount" FROM solutions WHERE id = $1', [s12]);
    expect(cntAfter?.commentCount).toBe(1);
    const data = await listCommentsByPost(ctx.db, p8, null);
    expect(data.bySolution[s12]?.map((c) => c.id)).not.toContain(comment.id);

    // Cả 3 báo cáo đều resolved, cùng ghi chú mặc định theo lý do
    const reports = await ctx.db.query<{ status: string; resolutionNote: string }>(
      'SELECT status, resolution_note AS "resolutionNote" FROM reports WHERE comment_id = $1',
      [comment.id],
    );
    expect(reports).toHaveLength(3);
    expect(reports.every((r) => r.status === 'resolved')).toBe(true);
    expect(new Set(reports.map((r) => r.resolutionNote)).size).toBe(1);
    // Ghi chú mặc định lấy theo lý do của báo cáo được xử lý (rLinh: spam)
    expect(reports[0]?.resolutionNote).toBe('Ẩn nội dung vi phạm (Spam / quảng cáo)');

    // Tác giả bình luận (an) + 3 người báo cáo đều nhận thông báo
    const authorNotif = await ctx.db.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND comment_id = $2 AND type = 'system'`, [
      ctx.users.an.id,
      comment.id,
    ]);
    expect(authorNotif).toHaveLength(1);
    for (const reporter of [ctx.users.linh, ctx.users.duc, ctx.users.ha]) {
      const rows = await ctx.db.query<{ type: string }>(
        `SELECT type FROM notifications WHERE user_id = $1 AND type = 'report_update' AND message LIKE '%đã được xử lý%'`,
        [reporter.id],
      );
      expect(rows.length).toBeGreaterThanOrEqual(1);
    }
    const [log] = await ctx.db.query<{ action: string; targetId: string }>(
      `SELECT action, target_id AS "targetId" FROM moderation_logs WHERE action = 'hide_comment' AND target_id = $1`,
      [comment.id],
    );
    expect(log).toEqual({ action: 'hide_comment', targetId: comment.id });
  });

  it('dismiss báo cáo bài p2 của an: bài vẫn published, ghi log dismiss_report, không có thông báo system cho tác giả', async () => {
    const [anReport] = await ctx.db.query<{ id: string }>(
      `SELECT id FROM reports WHERE post_id = $1 AND reporter_id = $2 AND status = 'open'`,
      [p2, ctx.users.an.id],
    );
    const res = await resolveReport(ctx.db, anReport!.id, ctx.users.mod, 'dismiss', 'Không vi phạm quy định');
    expect(res).toEqual({ ok: true, status: 'dismissed' });
    expect((await getPostDetail(ctx.db, p2, null))?.status).toBe('published');

    const [row] = await ctx.db.query<{ status: string; resolutionNote: string }>(
      'SELECT status, resolution_note AS "resolutionNote" FROM reports WHERE id = $1',
      [anReport!.id],
    );
    expect(row).toEqual({ status: 'dismissed', resolutionNote: 'Không vi phạm quy định' });
    const [log] = await ctx.db.query<{ action: string; targetType: string }>(
      `SELECT action, target_type AS "targetType" FROM moderation_logs WHERE target_id = $1 AND action = 'dismiss_report'`,
      [anReport!.id],
    );
    expect(log).toEqual({ action: 'dismiss_report', targetType: 'report' });

    const reporterNotif = await ctx.db.query<{ message: string }>(
      `SELECT message FROM notifications WHERE user_id = $1 AND type = 'report_update' ORDER BY created_at DESC LIMIT 1`,
      [ctx.users.an.id],
    );
    expect(reporterNotif[0]?.message).toContain('bỏ qua');
    // Không ẩn bài → không có thông báo system nào cho tác giả (mod) liên quan đến dismiss
    const systemNotif = await ctx.db.query(
      `SELECT 1 FROM notifications WHERE user_id = $1 AND post_id = $2 AND type = 'system' AND message LIKE '%bị ẩn%'`,
      [ctx.users.mod.id, p2],
    );
    expect(systemNotif).toHaveLength(0);

    await expectAppError(() => resolveReport(ctx.db, anReport!.id, ctx.users.mod, 'dismiss'), 'DUPLICATE', 409);
  });

  it('dismiss báo cáo spam trên bình luận c11 (seed): bình luận vẫn hiển thị, reporter linh nhận report_update', async () => {
    const res = await resolveReport(ctx.db, seedCommentReport, ctx.users.mod, 'dismiss', 'Đã nhắc nhở, không cần ẩn');
    expect(res).toEqual({ ok: true, status: 'dismissed' });
    const [cm] = await ctx.db.query<{ status: string; isDeleted: boolean }>(
      'SELECT status, is_deleted AS "isDeleted" FROM comments WHERE id = $1',
      [c11],
    );
    expect(cm).toEqual({ status: 'published', isDeleted: false });
    const data = await listCommentsByPost(
      ctx.db,
      await idOf('SELECT id FROM posts WHERE title = $1', ['Tích phân từng phần – bộ 5 bài tự luyện có đáp án'], 'p3'),
      null,
    );
    expect(data.general.map((c) => c.id)).toContain(c11);
    const [notif] = await ctx.db.query<{ message: string }>(
      `SELECT message FROM notifications WHERE user_id = $1 AND type = 'report_update' ORDER BY created_at DESC LIMIT 1`,
      [ctx.users.linh.id],
    );
    expect(notif?.message).toContain('bỏ qua');
    await expectAppError(() => resolveReport(ctx.db, seedCommentReport, ctx.users.mod, 'hide_target'), 'DUPLICATE', 409);
  });

  it('báo cáo lại sau khi bị bỏ qua được phép; hide_target bài p2 đóng mọi báo cáo mở, ẩn bài khỏi công khai', async () => {
    const again = await createReport(ctx.db, ctx.users.an, report('post', p2, 'spam', 'Báo cáo lại với bằng chứng mới.'));
    const openOnP2 = await ctx.db.query<{ id: string }>(`SELECT id FROM reports WHERE post_id = $1 AND status = 'open'`, [p2]);
    expect(openOnP2).toHaveLength(3); // duc, ha (từ trước) + an (mới)

    const res = await resolveReport(ctx.db, again.reportId, ctx.users.admin, 'hide_target', 'Nội dung quảng cáo trá hình');
    expect(res).toEqual({ ok: true, status: 'resolved' });

    expect(await getPostDetail(ctx.db, p2, null)).toBeNull();
    expect((await getPostDetail(ctx.db, p2, ctx.users.mod))?.status).toBe('hidden');
    // Tổng cộng 4 báo cáo trên p2: 1 đã dismissed + 3 vừa resolved
    const closed = await ctx.db.query<{ status: string }>('SELECT status FROM reports WHERE post_id = $1', [p2]);
    expect(closed).toHaveLength(4);
    expect(closed.filter((r) => r.status === 'resolved')).toHaveLength(3);
    expect(closed.filter((r) => r.status === 'dismissed')).toHaveLength(1);

    const guestList = await listPosts(ctx.db, { pageSize: 24, page: 1 }, null);
    expect(guestList.items.map((p) => p.id)).not.toContain(p2);

    const authorNotif = await ctx.db.query<{ message: string }>(
      `SELECT message FROM notifications WHERE user_id = $1 AND post_id = $2 AND type = 'system'`,
      [ctx.users.mod.id, p2],
    );
    expect(authorNotif).toHaveLength(1);
    expect(authorNotif[0]?.message).toContain('Spam / quảng cáo');

    const [log] = await ctx.db.query<{ action: string; note: string; moderatorId: string }>(
      `SELECT action, note, moderator_id AS "moderatorId" FROM moderation_logs WHERE target_id = $1 AND action = 'hide_post'`,
      [p2],
    );
    expect(log).toEqual({ action: 'hide_post', note: 'Nội dung quảng cáo trá hình', moderatorId: ctx.users.admin.id });

    // Báo cáo đã đóng → không xử lý lại được
    for (const r of openOnP2) {
      await expectAppError(() => resolveReport(ctx.db, r.id, ctx.users.mod, 'dismiss'), 'DUPLICATE', 409);
    }
  });

  it('sau khi xử lý hết: không còn báo cáo mở, số đếm khớp dữ liệu thật trong DB', async () => {
    const data = await getModerationData(ctx.db);
    expect(data.counts.openReports).toBe(0);
    expect(data.openReports).toEqual([]);
    expect(await count(`SELECT count(*)::int AS cnt FROM reports WHERE status = 'open'`, [])).toBe(0);
    const dbLogs = await count('SELECT count(*)::int AS cnt FROM moderation_logs', []);
    expect(data.counts.logs).toBe(dbLogs);
    expect(data.logs).toHaveLength(Math.min(30, dbLogs));
    expect(data.counts.pendingPosts).toBe(0);
    expect(data.counts.logs).toBeGreaterThan(3);
  });
});

export const _seedRefs = () => [p1];
