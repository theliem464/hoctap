import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  DEFAULT_COLLECTION_NAME,
  addBookmark,
  createCollection,
  deleteCollection,
  ensureDefaultCollection,
  getCollectionForUser,
  listCollections,
  removeBookmark,
  setStudyStatus,
  updateCollection,
} from '@/lib/services/collections';
import { getUnreadCount, listNotifications, markNotificationsRead } from '@/lib/services/notifications';
import { getPostDetail } from '@/lib/services/posts';
import { collectionCreateSchema, collectionUpdateSchema } from '@/lib/validation';

let ctx: TestContext;
let p1: string;
let p3: string;
let p5: string;
let p9: string;
let p10: string;
let p11: string;
let p12: string;
let anDefaultId: string;
let anMidtermId: string;
let anAlgebraId: string;

async function idOf(sql: string, params: unknown[], label: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>(sql, params);
  if (!row) throw new Error(`Không tìm thấy ${label}`);
  return row.id;
}

beforeAll(async () => {
  ctx = await setupTestDb();
  p1 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026'], 'p1');
  p3 = await idOf('SELECT id FROM posts WHERE title = $1', ['Tích phân từng phần – bộ 5 bài tự luyện có đáp án'], 'p3');
  p5 = await idOf('SELECT id FROM posts WHERE title = $1', ['Chéo hóa ma trận: khi nào và làm sao?'], 'p5');
  p9 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề thi cuối kỳ CTDL & Giải thuật – HK2 2024–2025'], 'p9');
  p10 = await idOf('SELECT id FROM posts WHERE title = $1', ['Nhóm K65 – Đề ôn tập giữa kỳ (nội bộ lớp)'], 'p10');
  p11 = await idOf('SELECT id FROM posts WHERE title = $1', ['Ghi chú cá nhân: 6 lỗi sai thường gặp khi tính giới hạn'], 'p11');
  p12 = await idOf('SELECT id FROM posts WHERE title = $1', ['Đề cương ôn tập Giải tích 1 – bản cập nhật 2026'], 'p12');
  anDefaultId = await idOf(
    'SELECT id FROM collections WHERE user_id = $1 AND is_default = true',
    [ctx.users.an.id],
    'bộ sưu tập mặc định của an',
  );
  anMidtermId = await idOf(
    'SELECT id FROM collections WHERE user_id = $1 AND name = $2',
    [ctx.users.an.id, 'Giữa kỳ Giải tích 1'],
    'Giữa kỳ Giải tích 1',
  );
  anAlgebraId = await idOf(
    'SELECT id FROM collections WHERE user_id = $1 AND name = $2',
    [ctx.users.an.id, 'Đại số – thi cuối kỳ'],
    'Đại số – thi cuối kỳ',
  );
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('bộ sưu tập: liệt kê, mặc định, tạo/sửa/xóa, phân quyền chủ sở hữu', () => {
  it('an có 3 bộ sưu tập, mặc định đứng đầu, đếm đúng postCount / doneCount', async () => {
    const list = await listCollections(ctx.db, ctx.users.an.id);
    expect(list.map((c) => c.id)).toEqual([anDefaultId, anMidtermId, anAlgebraId]);
    expect(list[0]).toMatchObject({
      name: DEFAULT_COLLECTION_NAME,
      isDefault: true,
      postCount: 3,
      doneCount: 2, // p2, p8 done; p9 chưa có trạng thái
    });
    expect(list[1]).toMatchObject({ name: 'Giữa kỳ Giải tích 1', isDefault: false, postCount: 4, doneCount: 1 }); // p1 done
    expect(list[2]).toMatchObject({ name: 'Đại số – thi cuối kỳ', postCount: 2, doneCount: 0 });
    expect(list.every((c) => (c.previewTitles?.length ?? 0) <= 3)).toBe(true);
    expect(list.every((c) => !c.hasPost)).toBe(true); // không truyền postId → không bộ nào được đánh dấu
    expect(list.reduce((sum, c) => sum + c.postCount, 0)).toBe(9);

    // linh chỉ có 1 bộ sưu tập mặc định với 3 bài
    const linhCols = await listCollections(ctx.db, ctx.users.linh.id);
    expect(linhCols).toHaveLength(1);
    expect(linhCols[0]).toMatchObject({ isDefault: true, postCount: 3 });
  });

  it('listCollections kèm postId đánh dấu hasPost đúng bộ sưu tập chứa bài', async () => {
    const list = await listCollections(ctx.db, ctx.users.an.id, p1);
    expect(list.map((c) => [c.id, c.hasPost])).toEqual([
      [anDefaultId, false],
      [anMidtermId, true],
      [anAlgebraId, false],
    ]);
  });

  it('ensureDefaultCollection idempotent: trả về bộ sưu tập mặc định sẵn có, không tạo thêm', async () => {
    expect(await ensureDefaultCollection(ctx.db, ctx.users.an.id)).toBe(anDefaultId);
    expect(await ensureDefaultCollection(ctx.db, ctx.users.an.id)).toBe(anDefaultId);
    expect(await listCollections(ctx.db, ctx.users.an.id)).toHaveLength(3);

    const linhDefault = await idOf('SELECT id FROM collections WHERE user_id = $1 AND is_default = true', [ctx.users.linh.id], 'default linh');
    expect(await ensureDefaultCollection(ctx.db, ctx.users.linh.id)).toBe(linhDefault);
    expect(await listCollections(ctx.db, ctx.users.linh.id)).toHaveLength(1);
  });

  it('tạo bộ sưu tập mới: chuẩn hóa tên qua schema, màu mặc định, chặn trùng tên không phân biệt hoa thường', async () => {
    const input = collectionCreateSchema.parse({ name: '  Ôn thi cuối kỳ  ', description: 'Tổng ôn trước kỳ thi.', color: '#0f8a7a' });
    const { collection } = await createCollection(ctx.db, ctx.users.an.id, input);
    expect(collection).toMatchObject({
      name: 'Ôn thi cuối kỳ',
      description: 'Tổng ôn trước kỳ thi.',
      color: '#0f8a7a',
      isDefault: false,
      postCount: 0,
      doneCount: 0,
      previewTitles: [],
    });

    const list = await listCollections(ctx.db, ctx.users.an.id);
    expect(list).toHaveLength(4);
    expect(list[0]?.id).toBe(anDefaultId); // mặc định vẫn đứng đầu
    expect(list[3]?.id).toBe(collection.id);

    await expectAppError(
      () => createCollection(ctx.db, ctx.users.an.id, collectionCreateSchema.parse({ name: 'ôn thi CUỐI kỳ' })),
      'DUPLICATE',
      409,
    );
    await expectAppError(
      () => createCollection(ctx.db, ctx.users.an.id, collectionCreateSchema.parse({ name: DEFAULT_COLLECTION_NAME })),
      'DUPLICATE',
      409,
    );
    // Người dùng khác được phép dùng cùng tên
    const linhCol = await createCollection(ctx.db, ctx.users.linh.id, collectionCreateSchema.parse({ name: 'Ôn thi cuối kỳ' }));
    expect(linhCol.collection.id).not.toBe(collection.id);
    expect(linhCol.collection.color).toBe('#2457d6'); // màu mặc định

    // Lưu lại id để test update/delete
    customColId = collection.id;
    linhColId = linhCol.collection.id;
  });

  it('updateCollection: chỉ chủ sở hữu, chặn trùng tên với bộ khác, cho phép đổi hoa thường chính nó', async () => {
    const updated = await updateCollection(
      ctx.db,
      customColId,
      ctx.users.an,
      collectionUpdateSchema.parse({ name: 'Ôn thi cuối kỳ – bản 2', description: 'Đã bổ sung đề năm trước.', color: '#6d3fc0' }),
    );
    expect(updated.collection).toMatchObject({
      id: customColId,
      name: 'Ôn thi cuối kỳ – bản 2',
      description: 'Đã bổ sung đề năm trước.',
      color: '#6d3fc0',
    });

    // Trùng tên bộ sưu tập khác → 409
    await expectAppError(
      () => updateCollection(ctx.db, customColId, ctx.users.an, collectionUpdateSchema.parse({ name: 'Đại số – thi cuối kỳ' })),
      'DUPLICATE',
      409,
    );
    // Đổi hoa thường của chính nó → hợp lệ
    const upper = await updateCollection(
      ctx.db,
      customColId,
      ctx.users.an,
      collectionUpdateSchema.parse({ name: 'ÔN THI CUỐI KỲ – BẢN 2' }),
    );
    expect(upper.collection.name).toBe('ÔN THI CUỐI KỲ – BẢN 2');

    // Người khác không được sửa (kể cả mod/admin)
    await expectAppError(
      () => updateCollection(ctx.db, customColId, ctx.users.linh, collectionUpdateSchema.parse({ name: 'Chiếm đoạt' })),
      'FORBIDDEN',
      403,
    );
    await expectAppError(
      () => updateCollection(ctx.db, customColId, ctx.users.mod, collectionUpdateSchema.parse({ name: 'Mod sửa hộ' })),
      'FORBIDDEN',
      403,
    );
    await expectAppError(
      () => updateCollection(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, collectionUpdateSchema.parse({ name: 'Không tồn tại' })),
      'NOT_FOUND',
      404,
    );
  });

  it('getCollectionForUser chỉ trả bộ sưu tập của chính user; người khác nhận 404', async () => {
    const own = await getCollectionForUser(ctx.db, anMidtermId, ctx.users.an.id);
    expect(own).toMatchObject({ id: anMidtermId, name: 'Giữa kỳ Giải tích 1', isDefault: false });
    await expectAppError(() => getCollectionForUser(ctx.db, anMidtermId, ctx.users.linh.id), 'NOT_FOUND', 404);
    await expectAppError(
      () => getCollectionForUser(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an.id),
      'NOT_FOUND',
      404,
    );
  });

  it('deleteCollection: không xóa được bộ mặc định (409 DEFAULT_COLLECTION), không xóa hộ được, xóa bộ thường thành công', async () => {
    await expectAppError(() => deleteCollection(ctx.db, anDefaultId, ctx.users.an), 'DEFAULT_COLLECTION', 409);
    await expectAppError(() => deleteCollection(ctx.db, customColId, ctx.users.linh), 'FORBIDDEN', 403);
    await expectAppError(
      () => deleteCollection(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an),
      'NOT_FOUND',
      404,
    );

    expect(await deleteCollection(ctx.db, customColId, ctx.users.an)).toEqual({ ok: true });
    const ids = (await listCollections(ctx.db, ctx.users.an.id)).map((c) => c.id);
    expect(ids).not.toContain(customColId);
    expect(ids).toHaveLength(3);
    await expectAppError(() => deleteCollection(ctx.db, customColId, ctx.users.an), 'NOT_FOUND', 404);

    // Dọn bộ sưu tập của linh
    expect(await deleteCollection(ctx.db, linhColId, ctx.users.linh)).toEqual({ ok: true });
  });
});

let customColId: string;
let linhColId: string;

describe('bookmark: idempotent, chỉ vào bộ sưu tập của mình, kiểm soát quyền xem bài', () => {
  it('an lưu p5 vào bộ mặc định: tạo bookmark, gọi lại không nhân đôi, postCount tăng', async () => {
    const first = await addBookmark(ctx.db, ctx.users.an, { postId: p5, collectionId: anDefaultId });
    expect(first.bookmark).toMatchObject({ postId: p5, collectionId: anDefaultId });
    expect(first.bookmark.id).toMatch(/^[0-9a-f-]{36}$/);
    const second = await addBookmark(ctx.db, ctx.users.an, { postId: p5, collectionId: anDefaultId });
    expect(second.bookmark.id).toBe(first.bookmark.id);

    const list = await listCollections(ctx.db, ctx.users.an.id, p5);
    expect(list[0]).toMatchObject({ id: anDefaultId, postCount: 4, hasPost: true });
    expect(await getPostDetail(ctx.db, p5, ctx.users.an)).toMatchObject({ viewerBookmarked: true });

    // Cùng một bài có thể lưu vào nhiều bộ sưu tập: thêm p3 vào bộ "Đại số – thi cuối kỳ" (đang có p5, p6)
    const other = await addBookmark(ctx.db, ctx.users.an, { postId: p3, collectionId: anAlgebraId });
    expect(other.bookmark).toMatchObject({ postId: p3, collectionId: anAlgebraId });
    expect((await listCollections(ctx.db, ctx.users.an.id)).find((c) => c.id === anAlgebraId)?.postCount).toBe(3);
  });

  it('không lưu được vào bộ sưu tập của người khác hoặc bộ không tồn tại (404)', async () => {
    const linhDefault = await idOf('SELECT id FROM collections WHERE user_id = $1 AND is_default = true', [ctx.users.linh.id], 'default linh');
    await expectAppError(() => addBookmark(ctx.db, ctx.users.an, { postId: p1, collectionId: linhDefault }), 'NOT_FOUND', 404);
    await expectAppError(
      () => addBookmark(ctx.db, ctx.users.an, { postId: p1, collectionId: '00000000-0000-4000-8000-000000000000' }),
      'NOT_FOUND',
      404,
    );
  });

  it('không bookmark được bài mình không có quyền xem (riêng tư, chờ duyệt, nhóm, không tồn tại)', async () => {
    const haDefault = await ensureDefaultCollection(ctx.db, ctx.users.ha.id);
    await expectAppError(() => addBookmark(ctx.db, ctx.users.an, { postId: p12, collectionId: anDefaultId }), 'NOT_FOUND', 404);
    await expectAppError(() => addBookmark(ctx.db, ctx.users.linh, { postId: p11, collectionId: anDefaultId }), 'NOT_FOUND', 404);
    await expectAppError(() => addBookmark(ctx.db, ctx.users.ha, { postId: p10, collectionId: haDefault }), 'NOT_FOUND', 404);
    await expectAppError(
      () => addBookmark(ctx.db, ctx.users.an, { postId: '00000000-0000-4000-8000-000000000000', collectionId: anDefaultId }),
      'NOT_FOUND',
      404,
    );
    // Chủ bài vẫn lưu được bài riêng tư của chính mình
    const own = await addBookmark(ctx.db, ctx.users.an, { postId: p11, collectionId: anDefaultId });
    expect(own.bookmark.postId).toBe(p11);
    // Thành viên nhóm lưu được bài nhóm
    const linDefault = await idOf('SELECT id FROM collections WHERE user_id = $1 AND is_default = true', [ctx.users.linh.id], 'default linh');
    const groupBookmark = await addBookmark(ctx.db, ctx.users.linh, { postId: p10, collectionId: linDefault });
    expect(groupBookmark.bookmark.postId).toBe(p10);
  });

  it('removeBookmark: gỡ được, idempotent, không gỡ hộ bộ sưu tập người khác', async () => {
    const linhDefault = await idOf('SELECT id FROM collections WHERE user_id = $1 AND is_default = true', [ctx.users.linh.id], 'default linh');
    await expectAppError(() => removeBookmark(ctx.db, ctx.users.an, { postId: p10, collectionId: linhDefault }), 'NOT_FOUND', 404);

    expect(await removeBookmark(ctx.db, ctx.users.an, { postId: p5, collectionId: anDefaultId })).toEqual({ ok: true });
    expect(await removeBookmark(ctx.db, ctx.users.an, { postId: p5, collectionId: anDefaultId })).toEqual({ ok: true }); // idempotent
    expect((await listCollections(ctx.db, ctx.users.an.id)).find((c) => c.id === anDefaultId)?.postCount).toBe(4); // 4 (bỏ p5, thêm p11) - 1

    // Gỡ toàn bộ dữ liệu test thêm vào để trả trạng thái ban đầu
    await removeBookmark(ctx.db, ctx.users.an, { postId: p3, collectionId: anAlgebraId });
    await removeBookmark(ctx.db, ctx.users.an, { postId: p11, collectionId: anDefaultId });
    await removeBookmark(ctx.db, ctx.users.linh, { postId: p10, collectionId: linhDefault });
    const list = await listCollections(ctx.db, ctx.users.an.id);
    expect(list.map((c) => c.postCount)).toEqual([3, 4, 2]);
    expect(list.reduce((s, c) => s + c.postCount, 0)).toBe(9);
  });
});

describe('setStudyStatus — trạng thái học cá nhân (upsert) & phản ánh vào bộ sưu tập', () => {
  it('an đổi p9 từ chưa có → done → review; doneCount của bộ mặc định cập nhật theo', async () => {
    const first = await setStudyStatus(ctx.db, p9, ctx.users.an, 'done');
    expect(first.status).toBe('done');
    expect(first.updatedAt).toBeTruthy();
    expect((await getPostDetail(ctx.db, p9, ctx.users.an))?.viewerStudyStatus).toBe('done');
    expect((await listCollections(ctx.db, ctx.users.an.id))[0]?.doneCount).toBe(3);

    const second = await setStudyStatus(ctx.db, p9, ctx.users.an, 'review');
    expect(second.status).toBe('review');
    expect((await getPostDetail(ctx.db, p9, ctx.users.an))?.viewerStudyStatus).toBe('review');
    expect((await listCollections(ctx.db, ctx.users.an.id))[0]?.doneCount).toBe(2);

    // Trạng thái của an không ảnh hưởng tới viewer khác
    expect((await getPostDetail(ctx.db, p9, ctx.users.linh))?.viewerStudyStatus).toBeNull();
    expect((await getPostDetail(ctx.db, p9, null))?.viewerStudyStatus).toBeNull();

    await setStudyStatus(ctx.db, p9, ctx.users.an, 'todo');
    expect((await listCollections(ctx.db, ctx.users.an.id))[0]?.doneCount).toBe(2);
  });

  it('các trạng thái hợp lệ đều lưu được; không đặt được cho bài không có quyền xem (404)', async () => {
    for (const status of ['todo', 'doing', 'done', 'review'] as const) {
      const res = await setStudyStatus(ctx.db, p1, ctx.users.linh, status);
      expect(res.status).toBe(status);
      expect((await getPostDetail(ctx.db, p1, ctx.users.linh))?.viewerStudyStatus).toBe(status);
    }
    await setStudyStatus(ctx.db, p1, ctx.users.linh, 'review'); // trả về giá trị seed

    await expectAppError(() => setStudyStatus(ctx.db, p11, ctx.users.linh, 'done'), 'NOT_FOUND', 404);
    await expectAppError(() => setStudyStatus(ctx.db, p12, ctx.users.an, 'done'), 'NOT_FOUND', 404);
    await expectAppError(() => setStudyStatus(ctx.db, p10, ctx.users.ha, 'done'), 'NOT_FOUND', 404);
    await expectAppError(
      () => setStudyStatus(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.an, 'done'),
      'NOT_FOUND',
      404,
    );
    // Chủ bài đặt trạng thái cho bài riêng tư của mình được
    expect((await setStudyStatus(ctx.db, p11, ctx.users.an, 'doing')).status).toBe('doing');
  });
});

describe('thông báo: liệt kê, lọc chưa đọc, đánh dấu đã đọc theo ids / all, cô lập theo người dùng', () => {
  it('listNotifications(an): 5 thông báo, 2 chưa đọc, mới nhất trước, đủ trường liên kết', async () => {
    const res = await listNotifications(ctx.db, ctx.users.an.id);
    expect(res.unreadCount).toBe(2);
    expect(res.notifications).toHaveLength(5);
    expect(res.notifications.map((n) => n.type)).toEqual(['solution_vote', 'new_solution', 'new_comment', 'new_solution', 'system']);
    expect(res.notifications.map((n) => n.readAt === null)).toEqual([false, true, true, false, false]);

    const newest = res.notifications[0]!;
    expect(newest.message).toContain('upvote lời giải của bạn');
    expect(newest.postId).toBeTruthy();
    expect(newest.solutionId).toBeTruthy();
    expect(newest.commentId).toBeNull();
    expect(newest.actorName).toBe('Phạm Thu Hà');
    expect(newest.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const unreadNewest = res.notifications[1]!;
    expect(unreadNewest.message).toContain('vừa nộp lời giải mới');
    expect(unreadNewest.actorName).toBe('Trần Thị Linh');
    expect(unreadNewest.solutionId).toBeTruthy();

    // Thông báo hệ thống không có actor
    const system = res.notifications[4]!;
    expect(system.actorName).toBeNull();
    expect(system.postId).toBeNull();
  });

  it('unreadOnly chỉ trả thông báo chưa đọc; limit được kẹp trong [1, 100]', async () => {
    const unread = await listNotifications(ctx.db, ctx.users.an.id, { unreadOnly: true });
    expect(unread.unreadCount).toBe(2);
    expect(unread.notifications).toHaveLength(2);
    expect(unread.notifications.every((n) => n.readAt === null)).toBe(true);
    expect(unread.notifications.map((n) => n.type)).toEqual(['new_solution', 'new_comment']);

    const limit1 = await listNotifications(ctx.db, ctx.users.an.id, { limit: 1 });
    expect(limit1.notifications).toHaveLength(1);
    expect(limit1.unreadCount).toBe(2);
    expect((await listNotifications(ctx.db, ctx.users.an.id, { limit: 0 })).notifications).toHaveLength(1);
    expect((await listNotifications(ctx.db, ctx.users.an.id, { limit: 5000 })).notifications).toHaveLength(5);
  });

  it('markNotificationsRead theo ids: chỉ đánh dấu thông báo của chính mình, idempotent, không đụng người khác', async () => {
    const linhUnread = (await listNotifications(ctx.db, ctx.users.linh.id, { unreadOnly: true })).notifications[0]!;
    expect(await getUnreadCount(ctx.db, ctx.users.linh.id)).toBe(1);

    const anUnread = (await listNotifications(ctx.db, ctx.users.an.id, { unreadOnly: true })).notifications;
    expect(anUnread).toHaveLength(2);

    // an cố đánh dấu thông báo chưa đọc của linh → không có tác dụng với linh, an cũng không đổi
    const hijack = await markNotificationsRead(ctx.db, ctx.users.an.id, { ids: [linhUnread.id] });
    expect(hijack.unreadCount).toBe(2);
    expect(await getUnreadCount(ctx.db, ctx.users.linh.id)).toBe(1);

    // Đánh dấu 1 thông báo của an
    const one = await markNotificationsRead(ctx.db, ctx.users.an.id, { ids: [anUnread[0]!.id] });
    expect(one).toEqual({ ok: true, unreadCount: 1 });
    // Gọi lại cùng id → vẫn 1
    const again = await markNotificationsRead(ctx.db, ctx.users.an.id, { ids: [anUnread[0]!.id] });
    expect(again.unreadCount).toBe(1);
    const unread = await listNotifications(ctx.db, ctx.users.an.id, { unreadOnly: true });
    expect(unread.notifications.map((n) => n.id)).toEqual([anUnread[1]!.id]);
    expect(unread.notifications[0]?.readAt).toBeNull();

    // Danh sách ids rỗng không đổi gì
    expect((await markNotificationsRead(ctx.db, ctx.users.linh.id, { ids: [] })).unreadCount).toBe(1);
  });

  it('markNotificationsRead all: đánh dấu toàn bộ của user đó, không ảnh hưởng người khác', async () => {
    const res = await markNotificationsRead(ctx.db, ctx.users.an.id, { all: true });
    expect(res).toEqual({ ok: true, unreadCount: 0 });
    expect((await listNotifications(ctx.db, ctx.users.an.id, { unreadOnly: true })).notifications).toEqual([]);
    expect(await getUnreadCount(ctx.db, ctx.users.an.id)).toBe(0);
    // Những người khác vẫn giữ thông báo chưa đọc
    expect(await getUnreadCount(ctx.db, ctx.users.linh.id)).toBe(1);
    expect(await getUnreadCount(ctx.db, ctx.users.mod.id)).toBe(1);
    expect(await getUnreadCount(ctx.db, ctx.users.duc.id)).toBe(1);
    expect(await getUnreadCount(ctx.db, ctx.users.ha.id)).toBe(0);

    const linRes = await markNotificationsRead(ctx.db, ctx.users.linh.id, { all: true });
    expect(linRes.unreadCount).toBe(0);
    expect(await getUnreadCount(ctx.db, ctx.users.mod.id)).toBe(1);

    // Người chưa có thông báo nào
    expect(await getUnreadCount(ctx.db, ctx.users.ha.id)).toBe(0);
    expect((await listNotifications(ctx.db, ctx.users.ha.id)).notifications).toEqual([]);
  });
});
