import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  createComment,
  deleteComment,
  getCommentById,
  getCommentVersions,
  listCommentsByPost,
  toggleCommentVote,
  updateComment,
} from '@/lib/services/comments';
import { deleteSolution } from '@/lib/services/solutions';
import { commentCreateSchema, commentUpdateSchema } from '@/lib/validation';

let ctx: TestContext;
let p1: string;
let p3: string;
let p10: string;
let p11: string;
let p12: string;
let s1: string;
let s2: string;
let s3: string;
let s4: string;
let s5: string;
let s12: string;
let c1: string; // p1, duc, question "Câu 2b", gốc
let c2: string; // reply của mod cho c1
let c3: string; // p1, linh, post
let c4: string; // p1, ha, solution s1
let c5: string; // p1, an, solution s1
let c6: string; // p1, duc, solution s2
let c7: string; // p3, ha, question "Bài 4"
let c11: string; // p3, duc, post
let s1DucComment: string; // bình luận mới của duc dưới s1 (tạo trong test)

async function idOf(sql: string, params: unknown[], label: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>(sql, params);
  if (!row) throw new Error(`Không tìm thấy ${label}`);
  return row.id;
}

async function commentCount(where: string, params: unknown[]): Promise<number> {
  const [row] = await ctx.db.query<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM notifications WHERE ${where}`, params);
  return row?.cnt ?? 0;
}

async function solutionCommentCount(solutionId: string): Promise<number> {
  const [row] = await ctx.db.query<{ cnt: number }>(
    'SELECT comment_count AS cnt FROM solutions WHERE id = $1',
    [solutionId],
  );
  return row?.cnt ?? -1;
}

function cInput(bodyMd: string, extra: Record<string, unknown> = {}) {
  return commentCreateSchema.parse({ bodyMd, ...extra });
}

beforeAll(async () => {
  ctx = await setupTestDb();
  p1 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026'], 'p1');
  p3 = await idOf('SELECT id FROM posts WHERE title = $1', ['Tích phân từng phần – bộ 5 bài tự luyện có đáp án'], 'p3');
  p10 = await idOf('SELECT id FROM posts WHERE title = $1', ['Nhóm K65 – Đề ôn tập giữa kỳ (nội bộ lớp)'], 'p10');
  p11 = await idOf('SELECT id FROM posts WHERE title = $1', ['Ghi chú cá nhân: 6 lỗi sai thường gặp khi tính giới hạn'], 'p11');
  p12 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề cương ôn tập Giải tích 1 – bản cập nhật 2026'], 'p12');
  s1 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Đáp án chuẩn – đầy đủ 4 câu'], 's1');
  s2 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Bài làm của mình (câu 1, 3, 4)'], 's2');
  s3 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Câu 1b và câu 2 theo hướng đạo hàm'], 's3');
  s4 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Đáp án đầy đủ 5 bài + nhận xét nhanh'], 's4');
  s5 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Góp thêm cách làm bài 3, 4, 5'], 's5');
  s12 = await idOf('SELECT id FROM solutions WHERE title = $1', ['Công thức truy hồi + code Python có truy vết'], 's12');

  c1 = await idOf(
    `SELECT id FROM comments WHERE post_id = $1 AND author_id = $2 AND solution_id IS NULL AND parent_id IS NULL`,
    [p1, ctx.users.duc.id],
    'c1',
  );
  c2 = await idOf('SELECT id FROM comments WHERE parent_id = $1', [c1], 'c2');
  c3 = await idOf(
    `SELECT id FROM comments WHERE post_id = $1 AND author_id = $2 AND solution_id IS NULL AND parent_id IS NULL`,
    [p1, ctx.users.linh.id],
    'c3',
  );
  c4 = await idOf('SELECT id FROM comments WHERE solution_id = $1 AND author_id = $2', [s1, ctx.users.ha.id], 'c4');
  c5 = await idOf('SELECT id FROM comments WHERE solution_id = $1 AND author_id = $2', [s1, ctx.users.an.id], 'c5');
  c6 = await idOf('SELECT id FROM comments WHERE solution_id = $1 AND author_id = $2', [s2, ctx.users.duc.id], 'c6');
  c7 = await idOf(
    `SELECT id FROM comments WHERE post_id = $1 AND author_id = $2 AND solution_id IS NULL AND parent_id IS NULL`,
    [p3, ctx.users.ha.id],
    'c7',
  );
  c11 = await idOf(
    `SELECT id FROM comments WHERE post_id = $1 AND author_id = $2 AND solution_id IS NULL AND parent_id IS NULL`,
    [p3, ctx.users.duc.id],
    'c11',
  );
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('listCommentsByPost — gom theo ngữ cảnh & cây trả lời', () => {
  it('bài p1: bình luận chung (câu hỏi + reply) tách khỏi bình luận theo từng lời giải', async () => {
    const data = await listCommentsByPost(ctx.db, p1, null);
    expect(data.general.map((c) => c.id)).toEqual([c1, c3]);
    expect(data.general[0]).toMatchObject({ contextType: 'question', questionLabel: 'Câu 2b', parentId: null, voteCount: 0 });
    expect(data.general[0]?.replies.map((r) => r.id)).toEqual([c2]);
    expect(data.general[0]?.replies[0]).toMatchObject({ contextType: 'question', questionLabel: 'Câu 2b', parentId: c1 });
    expect(data.general[1]).toMatchObject({ contextType: 'post', questionLabel: null, voteCount: 3, viewerHasVoted: false });

    expect(Object.keys(data.bySolution).sort()).toEqual([s1, s2].sort());
    expect(data.bySolution[s1]?.map((c) => c.id)).toEqual([c4, c5]);
    expect(data.bySolution[s1]?.[0]).toMatchObject({ contextType: 'solution', solutionId: s1, questionLabel: null });
    expect(data.bySolution[s2]?.map((c) => c.id)).toEqual([c6]);
  });

  it('viewerHasVoted đúng theo phiếu của viewer', async () => {
    const asAn = await listCommentsByPost(ctx.db, p1, ctx.users.an);
    expect(asAn.general.find((c) => c.id === c3)?.viewerHasVoted).toBe(true);
    expect(asAn.general.find((c) => c.id === c1)?.viewerHasVoted).toBe(false);
    expect(asAn.bySolution[s1]?.find((c) => c.id === c4)?.viewerHasVoted).toBe(true);
    expect(asAn.bySolution[s2]?.find((c) => c.id === c6)?.viewerHasVoted).toBe(false);
  });

  it('bài p3: chỉ có bình luận chung theo câu hỏi "Bài 4" (reply của an) và bình luận post', async () => {
    const data = await listCommentsByPost(ctx.db, p3, null);
    expect(data.general.map((c) => c.id)).toEqual([c7, c11]);
    expect(data.general[0]).toMatchObject({ contextType: 'question', questionLabel: 'Bài 4' });
    expect(data.general[0]?.replies.map((r) => r.id)).toHaveLength(1);
    expect(data.general[0]?.replies[0]).toMatchObject({ contextType: 'question', questionLabel: 'Bài 4' });
    expect(data.bySolution).toEqual({});
  });
});

describe('createComment — ngữ cảnh bài đăng / câu hỏi / lời giải, reply kế thừa ngữ cảnh, thông báo', () => {
  it('bình luận chung dưới bài: contextType=post, version 1, báo cho tác giả bài (không tự báo mình)', async () => {
    const { comment } = await createComment(ctx.db, p1, ctx.users.an, cInput('Cảm ơn mod đã chia sẻ đề rất sát chương trình.'));
    expect(comment).toMatchObject({
      postId: p1,
      solutionId: null,
      parentId: null,
      contextType: 'post',
      questionLabel: null,
      status: 'published',
      isDeleted: false,
      voteCount: 0,
      version: 1,
      attachments: [],
      replies: [],
    });
    expect(comment.author).toMatchObject({ id: ctx.users.an.id, role: 'user' });
    const rows = await ctx.db.query<{ userId: string; type: string }>(
      'SELECT user_id AS "userId", type FROM notifications WHERE comment_id = $1',
      [comment.id],
    );
    expect(rows).toEqual([{ userId: ctx.users.mod.id, type: 'new_comment' }]);
  });

  it('bình luận theo câu hỏi: bắt buộc nhãn câu hỏi, tối đa 40 ký tự', async () => {
    // Tầng schema (Zod) đã chặn trước khi tới service
    expect(commentCreateSchema.safeParse({ bodyMd: 'Câu này giải sao ạ?', contextType: 'question' }).success).toBe(false);
    expect(commentCreateSchema.safeParse({ bodyMd: 'Câu này giải sao ạ?', contextType: 'question', questionLabel: '   ' }).success).toBe(false);
    expect(commentCreateSchema.safeParse({ bodyMd: 'Nội dung.', contextType: 'question', questionLabel: 'x'.repeat(41) }).success).toBe(false);

    // Phòng thủ ở tầng service nếu input lọt qua validation
    const base = { ...cInput('Câu này giải sao ạ?'), contextType: 'question' as const };
    const missing = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, { ...base, questionLabel: null }),
      'VALIDATION_ERROR',
      422,
    );
    expect(missing.details).toEqual([expect.objectContaining({ path: 'questionLabel' })]);
    const blank = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, { ...base, questionLabel: '   ' }),
      'VALIDATION_ERROR',
      422,
    );
    expect(blank.details).toEqual([expect.objectContaining({ path: 'questionLabel' })]);

    const longLabel = 'x'.repeat(41);
    const tooLong = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, { ...base, bodyMd: 'Nội dung hợp lệ.', questionLabel: longLabel }),
      'VALIDATION_ERROR',
      422,
    );
    expect(tooLong.details).toEqual([expect.objectContaining({ path: 'questionLabel' })]);
  });

  it('bình luận theo câu hỏi hợp lệ: lưu questionLabel và thông báo tác giả bài', async () => {
    const { comment } = await createComment(
      ctx.db,
      p1,
      ctx.users.an,
      cInput('Ở câu 3, mình chưa hiểu bước đổi biến. Ai giải thích giúp?', { contextType: 'question', questionLabel: '  Câu 3  ' }),
    );
    expect(comment).toMatchObject({ contextType: 'question', questionLabel: 'Câu 3', solutionId: null, parentId: null });
    expect(await commentCount('comment_id = $1', [comment.id])).toBe(1);
    const [notif] = await ctx.db.query<{ userId: string }>('SELECT user_id AS "userId" FROM notifications WHERE comment_id = $1', [comment.id]);
    expect(notif?.userId).toBe(ctx.users.mod.id);
  });

  it('reply cho bình luận câu hỏi: kế thừa contextType + questionLabel của cha, báo tác giả cha + tác giả bài', async () => {
    const { comment } = await createComment(ctx.db, p1, ctx.users.an, cInput('Mình nghĩ câu 2b nên tách trường hợp x → 0⁺ và x → 0⁻.', { parentId: c1 }));
    expect(comment).toMatchObject({ parentId: c1, contextType: 'question', questionLabel: 'Câu 2b', solutionId: null });

    const recipients = await ctx.db.query<{ userId: string }>(
      'SELECT user_id AS "userId" FROM notifications WHERE comment_id = $1 ORDER BY user_id',
      [comment.id],
    );
    expect(new Set(recipients.map((r) => r.userId))).toEqual(new Set([ctx.users.mod.id, ctx.users.duc.id]));

    const data = await listCommentsByPost(ctx.db, p1, null);
    const root = data.general.find((c) => c.id === c1);
    expect(root?.replies.map((r) => r.id)).toEqual([c2, comment.id]);
  });

  it('reply không hợp lệ: parentId không tồn tại / thuộc bài khác / solutionId xung đột → 422', async () => {
    const badParent = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, cInput('Trả lời bình luận không tồn tại.', { parentId: '00000000-0000-4000-8000-000000000000' })),
      'VALIDATION_ERROR',
      422,
    );
    expect(badParent.details).toEqual([expect.objectContaining({ path: 'parentId' })]);

    const otherPostParent = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, cInput('Trả lời bình luận của bài khác.', { parentId: c7 })),
      'VALIDATION_ERROR',
      422,
    );
    expect(otherPostParent.details).toEqual([expect.objectContaining({ path: 'parentId' })]);

    // c6 thuộc lời giải s2; truyền solutionId s1 (khác lời giải của cha) → lỗi
    const conflict = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, cInput('Trả lời nhưng gắn sai lời giải.', { parentId: c6, solutionId: s1 })),
      'VALIDATION_ERROR',
      422,
    );
    expect(conflict.details).toEqual([expect.objectContaining({ path: 'solutionId' })]);
  });

  it('bình luận dưới lời giải: gắn solutionId, contextType=solution, tăng comment_count, báo tác giả lời giải', async () => {
    expect(await solutionCommentCount(s1)).toBe(2);
    const { comment } = await createComment(ctx.db, p1, ctx.users.duc, cInput('Chỗ câu 2 thầy dùng định lý kẹp rất gọn, em học được cách trình bày.', { solutionId: s1 }));
    s1DucComment = comment.id;
    expect(comment).toMatchObject({ solutionId: s1, contextType: 'solution', questionLabel: null, parentId: null });
    expect(await solutionCommentCount(s1)).toBe(3);

    const rows = await ctx.db.query<{ userId: string; solutionId: string | null }>(
      'SELECT user_id AS "userId", solution_id AS "solutionId" FROM notifications WHERE comment_id = $1',
      [comment.id],
    );
    expect(rows).toEqual([{ userId: ctx.users.mod.id, solutionId: s1 }]);
  });

  it('reply dưới bình luận của lời giải: kế thừa solutionId, báo tác giả lời giải + tác giả bình luận cha', async () => {
    expect(await solutionCommentCount(s2)).toBe(1);
    const { comment } = await createComment(
      ctx.db,
      p1,
      ctx.users.an,
      cInput('Mình cũng ra cùng kết quả ở câu 1, chỉ khác bước rút gọn.', { parentId: c6 }),
    );
    expect(comment).toMatchObject({ parentId: c6, solutionId: s2, contextType: 'solution', questionLabel: null });
    expect(await solutionCommentCount(s2)).toBe(2);

    const rows = await ctx.db.query<{ userId: string }>(
      'SELECT user_id AS "userId" FROM notifications WHERE comment_id = $1',
      [comment.id],
    );
    expect(new Set(rows.map((r) => r.userId))).toEqual(new Set([ctx.users.linh.id, ctx.users.duc.id]));
  });

  it('lời giải không thuộc bài / đã bị ẩn → 422 (path solutionId)', async () => {
    const otherPost = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.an, cInput('Gắn lời giải bài khác.', { solutionId: s4 })),
      'VALIDATION_ERROR',
      422,
    );
    expect(otherPost.details).toEqual([expect.objectContaining({ path: 'solutionId' })]);

    await deleteSolution(ctx.db, s3, ctx.users.mod);
    const hidden = await expectAppError(
      () => createComment(ctx.db, p1, ctx.users.duc, cInput('Bình luận vào lời giải đã bị ẩn.', { solutionId: s3 })),
      'VALIDATION_ERROR',
      422,
    );
    expect(hidden.details).toEqual([expect.objectContaining({ path: 'solutionId' })]);
  });

  it('không bình luận được bài chưa duyệt (403 với tác giả bài pending) hoặc bài không được xem (404)', async () => {
    await expectAppError(() => createComment(ctx.db, p12, ctx.users.duc, cInput('Bình luận khi bài đang chờ duyệt.')), 'FORBIDDEN', 403);
    await expectAppError(() => createComment(ctx.db, p11, ctx.users.linh, cInput('Bình luận vào bài riêng tư người khác.')), 'NOT_FOUND', 404);
  });

  it('bình luận trên bài riêng tư của chính mình: hợp lệ, không tự gửi thông báo', async () => {
    const { comment } = await createComment(ctx.db, p11, ctx.users.an, cInput('Tự nhắc: nhớ xét dấu khi nhân liên hợp.'));
    expect(comment.postId).toBe(p11);
    expect(await commentCount('comment_id = $1', [comment.id])).toBe(0);
  });
});

describe('toggleCommentVote — upvote/bỏ upvote bình luận, chống tự vote', () => {
  it('không cho tự upvote bình luận của mình (403 SELF_VOTE_NOT_ALLOWED)', async () => {
    await expectAppError(() => toggleCommentVote(ctx.db, c3, ctx.users.linh), 'SELF_VOTE_NOT_ALLOWED', 403);
    await expectAppError(() => toggleCommentVote(ctx.db, c5, ctx.users.an), 'SELF_VOTE_NOT_ALLOWED', 403);
    await expectAppError(
      () => toggleCommentVote(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an),
      'NOT_FOUND',
      404,
    );
  });

  it('duc đã vote sẵn c3: bỏ vote → 2, vote lại → 3; c4 với linh: vote → 2, bỏ → 1', async () => {
    expect(await toggleCommentVote(ctx.db, c3, ctx.users.duc)).toEqual({ voted: false, voteCount: 2 });
    expect(await toggleCommentVote(ctx.db, c3, ctx.users.duc)).toEqual({ voted: true, voteCount: 3 });

    expect(await toggleCommentVote(ctx.db, c4, ctx.users.linh)).toEqual({ voted: true, voteCount: 2 });
    expect(await toggleCommentVote(ctx.db, c4, ctx.users.linh)).toEqual({ voted: false, voteCount: 1 });

    const asLinh = await getCommentById(ctx.db, c4, ctx.users.linh);
    expect(asLinh).toMatchObject({ voteCount: 1, viewerHasVoted: false });
    const asDuc = await getCommentById(ctx.db, c3, ctx.users.duc);
    expect(asDuc).toMatchObject({ voteCount: 3, viewerHasVoted: true });
  });
});

describe('updateComment — chỉ tác giả, versioning khi đổi nội dung', () => {
  it('tác giả sửa c5: tăng version 2; giữ nguyên nội dung không tăng; người khác (kể cả mod) → 403', async () => {
    const newBody = 'Chỗ câu 2 em nên dùng định lý kẹp thay vì L’Hôpital, ngắn hơn nhiều.';
    const res = await updateComment(ctx.db, c5, ctx.users.an, commentUpdateSchema.parse({ bodyMd: newBody }));
    expect(res.comment).toMatchObject({ id: c5, bodyMd: newBody, version: 2 });

    const same = await updateComment(ctx.db, c5, ctx.users.an, commentUpdateSchema.parse({ bodyMd: newBody }));
    expect(same.comment.version).toBe(2);

    await expectAppError(() => updateComment(ctx.db, c5, ctx.users.duc, commentUpdateSchema.parse({ bodyMd: 'Sửa hộ.' })), 'FORBIDDEN', 403);
    await expectAppError(() => updateComment(ctx.db, c5, ctx.users.mod, commentUpdateSchema.parse({ bodyMd: 'Mod sửa hộ.' })), 'FORBIDDEN', 403);
    await expectAppError(
      () => updateComment(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, commentUpdateSchema.parse({ bodyMd: 'Không tồn tại.' })),
      'NOT_FOUND',
      404,
    );

    const versions = await getCommentVersions(ctx.db, c5, null);
    expect(versions.map((v) => v.version)).toEqual([2, 1]);
    expect(versions[0]).toMatchObject({ isCurrent: true, bodyMd: newBody, title: 'Bình luận' });
    expect(versions[1]).toMatchObject({ isCurrent: false, version: 1 });
    expect(versions[0]?.editorName).toBeTruthy();
  });

  it('tiêu đề version của bình luận theo câu hỏi có nhãn câu hỏi', async () => {
    const { comment } = await createComment(ctx.db, p1, ctx.users.linh, cInput('Bình luận câu hỏi ban đầu.', { contextType: 'question', questionLabel: 'Câu 4' }));
    await updateComment(ctx.db, comment.id, ctx.users.linh, commentUpdateSchema.parse({ bodyMd: 'Bình luận câu hỏi đã chỉnh sửa.' }));
    const versions = await getCommentVersions(ctx.db, comment.id, null);
    expect(versions.map((v) => v.version)).toEqual([2, 1]);
    expect(versions[0]?.title).toBe('Bình luận · Câu 4');
    expect(versions[0]?.bodyMd).toBe('Bình luận câu hỏi đã chỉnh sửa.');
  });
});

describe('deleteComment — xóa mềm, quyền tác giả/mod, log & thông báo', () => {
  it('tác giả xóa c5: biến mất khỏi danh sách, giảm comment_count của lời giải, không ghi log', async () => {
    const res = await deleteComment(ctx.db, c5, ctx.users.an);
    expect(res).toEqual({ ok: true });
    expect(await getCommentById(ctx.db, c5, null)).toBeNull();
    expect(await getCommentById(ctx.db, c5, ctx.users.an)).toBeNull();
    expect(await solutionCommentCount(s1)).toBe(2); // 3 → 2
    const data = await listCommentsByPost(ctx.db, p1, null);
    expect(data.bySolution[s1]?.map((c) => c.id)).toEqual([c4, s1DucComment]);

    const [row] = await ctx.db.query<{ isDeleted: boolean }>('SELECT is_deleted AS "isDeleted" FROM comments WHERE id = $1', [c5]);
    expect(row?.isDeleted).toBe(true);

    // Đã xóa mềm: không vote / sửa được nữa
    await expectAppError(() => toggleCommentVote(ctx.db, c5, ctx.users.duc), 'NOT_FOUND', 404);
    await expectAppError(() => updateComment(ctx.db, c5, ctx.users.an, commentUpdateSchema.parse({ bodyMd: 'Sửa bình luận đã xóa.' })), 'FORBIDDEN', 403);
    // Xóa lại lần nữa vẫn ok
    expect(await deleteComment(ctx.db, c5, ctx.users.an)).toEqual({ ok: true });

    // Lịch sử version của bình luận đã xóa: công khai không xem được, tác giả/mod xem được
    await expectAppError(() => getCommentVersions(ctx.db, c5, null), 'NOT_FOUND', 404);
    await expectAppError(() => getCommentVersions(ctx.db, c5, ctx.users.duc), 'NOT_FOUND', 404);
    expect(await getCommentVersions(ctx.db, c5, ctx.users.an)).toHaveLength(2);
    expect(await getCommentVersions(ctx.db, c5, ctx.users.mod)).toHaveLength(2);
  });

  it('người khác không được xóa bình luận của người khác (403); mod xóa hộ ghi log + thông báo system', async () => {
    await expectAppError(() => deleteComment(ctx.db, c4, ctx.users.an), 'FORBIDDEN', 403);
    await expectAppError(
      () => deleteComment(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.mod),
      'NOT_FOUND',
      404,
    );

    expect(await deleteComment(ctx.db, c4, ctx.users.mod)).toEqual({ ok: true });
    expect(await solutionCommentCount(s1)).toBe(1);
    const data = await listCommentsByPost(ctx.db, p1, null);
    expect(data.bySolution[s1]?.map((c) => c.id)).toEqual([s1DucComment]);

    const logs = await ctx.db.query<{ action: string; targetType: string }>(
      `SELECT action, target_type AS "targetType" FROM moderation_logs WHERE target_id = $1`,
      [c4],
    );
    expect(logs).toEqual([{ action: 'delete_comment', targetType: 'comment' }]);
    const rows = await ctx.db.query<{ userId: string; type: string }>(
      'SELECT user_id AS "userId", type FROM notifications WHERE comment_id = $1',
      [c4],
    );
    expect(rows).toEqual([{ userId: ctx.users.ha.id, type: 'system' }]);

    // Xóa lại không ghi thêm log/thông báo
    await deleteComment(ctx.db, c4, ctx.users.mod);
    expect(await ctx.db.query(`SELECT 1 FROM moderation_logs WHERE target_id = $1`, [c4])).toHaveLength(1);
    expect(await commentCount('comment_id = $1', [c4])).toBe(1);
  });

  it('xóa bình luận cha: các reply vẫn hiển thị và được đưa lên cấp gốc', async () => {
    expect(await deleteComment(ctx.db, c1, ctx.users.mod)).toEqual({ ok: true });
    const data = await listCommentsByPost(ctx.db, p1, null);
    const ids = data.general.map((c) => c.id);
    expect(ids).not.toContain(c1);
    expect(ids).toContain(c2);
    expect(ids).toContain(c3);
    const promoted = data.general.find((c) => c.id === c2);
    expect(promoted).toMatchObject({ parentId: c1, contextType: 'question', questionLabel: 'Câu 2b' });
  });

  it('lịch sử bình luận trong bài nhóm / riêng tư kiểm soát đúng quyền xem bài', async () => {
    const { comment: groupComment } = await createComment(ctx.db, p10, ctx.users.linh, cInput('Mọi người làm câu 2 chưa?'));
    await expectAppError(() => getCommentVersions(ctx.db, groupComment.id, null), 'NOT_FOUND', 404);
    await expectAppError(() => getCommentVersions(ctx.db, groupComment.id, ctx.users.ha), 'NOT_FOUND', 404);
    expect(await getCommentVersions(ctx.db, groupComment.id, ctx.users.an)).toHaveLength(1);
    expect(await getCommentVersions(ctx.db, groupComment.id, ctx.users.mod)).toHaveLength(1);

    const [privRow] = await ctx.db.query<{ id: string }>('SELECT id FROM comments WHERE post_id = $1 LIMIT 1', [p11]);
    const privComment = privRow!.id;
    await expectAppError(() => getCommentVersions(ctx.db, privComment, null), 'NOT_FOUND', 404);
    await expectAppError(() => getCommentVersions(ctx.db, privComment, ctx.users.linh), 'NOT_FOUND', 404);
    await expectAppError(() => getCommentVersions(ctx.db, privComment, ctx.users.mod), 'NOT_FOUND', 404);
    expect(await getCommentVersions(ctx.db, privComment, ctx.users.an)).toHaveLength(1);
  });
});

export const _seedRefs = () => [c11, s5, s12];
