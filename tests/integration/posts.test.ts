import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import { postCreateSchema, postUpdateSchema } from '@/lib/validation';
import {
  createPost,
  getPostDetail,
  getPostVersions,
  listMyPosts,
  listPosts,
  updatePost,
} from '@/lib/services/posts';
import { listSubjectsWithChapters } from '@/lib/services/subjects';
import { moderatePost } from '@/lib/services/moderation';
import type { SessionUser } from '@/lib/types';

let ctx: TestContext;
let gt: { id: string; chapters: Array<{ id: string; name: string }> };
let dstt: { id: string; chapters: Array<{ id: string; name: string }> };
let g1: string;

const TITLE = {
  p1: 'Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026',
  p2: 'Giới hạn hàm số: 12 dạng bài và cách chọn hướng giải',
  p3: 'Tích phân từng phần – bộ 5 bài tự luyện có đáp án',
  p10: 'Nhóm K65 – Đề ôn tập giữa kỳ (nội bộ lớp)',
  p11: 'Ghi chú cá nhân: 6 lỗi sai thường gặp khi tính giới hạn',
  p12: 'Đề cương ôn tập Giải tích 1 – bản cập nhật 2026',
  p13: 'Tổng hợp file công thức Giải tích 1 cực ngắn cho kỳ thi giữa kỳ',
};

async function seededPostId(title: string): Promise<string> {
  const [row] = await ctx.db.query<{ id: string }>('SELECT id FROM posts WHERE title = $1', [title]);
  if (!row) throw new Error(`Không tìm thấy bài seed: ${title}`);
  return row.id;
}

function input(extra: Record<string, unknown> = {}) {
  return postCreateSchema.parse({
    title: 'Đề ôn tập giới hạn hàm số cơ bản',
    bodyMd: 'Tính các giới hạn sau bằng định nghĩa và quy tắc L’Hôpital.',
    subjectId: gt.id,
    type: 'problem',
    ...extra,
  });
}

beforeAll(async () => {
  ctx = await setupTestDb();
  const subjects = await listSubjectsWithChapters(ctx.db);
  gt = subjects.find((s) => s.slug === 'giai-tich-1')!;
  dstt = subjects.find((s) => s.slug === 'dai-so-tuyen-tinh')!;
  const groups = await ctx.db.query<{ id: string }>(`SELECT id FROM groups WHERE slug = 'k65-giai-tich-1-clc'`);
  g1 = groups[0]!.id;
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('listPosts — tầm nhìn theo vai trò & quyền riêng tư', () => {
  it('khách chỉ thấy 9 bài công khai đã published; không thấy bài nhóm, riêng tư, chờ duyệt', async () => {
    const res = await listPosts(ctx.db, { pageSize: 24, page: 1 }, null);
    expect(res.total).toBe(9);
    expect(res.items).toHaveLength(9);
    const titles = res.items.map((p) => p.title);
    expect(titles).not.toContain(TITLE.p10);
    expect(titles).not.toContain(TITLE.p11);
    expect(titles).not.toContain(TITLE.p12);
    expect(titles).not.toContain(TITLE.p13);
    expect(res.items.every((p) => p.visibility === 'public' && p.status === 'published')).toBe(true);
    // Bài ghim p1 đứng đầu khi sort mặc định (newest)
    expect(res.items[0]?.title).toBe(TITLE.p1);
    expect(res.items[0]?.isPinned).toBe(true);
  });

  it('an thấy 11 bài (thêm bài nhóm K65 và bài riêng tư của mình); mod thấy 10 bài (không thấy bài riêng tư)', async () => {
    const asAn = await listPosts(ctx.db, { pageSize: 24, page: 1 }, ctx.users.an);
    expect(asAn.total).toBe(11);
    const anTitles = asAn.items.map((p) => p.title);
    expect(anTitles).toContain(TITLE.p10);
    expect(anTitles).toContain(TITLE.p11);
    expect(anTitles).not.toContain(TITLE.p12);

    const asMod = await listPosts(ctx.db, { pageSize: 24, page: 1 }, ctx.users.mod);
    expect(asMod.total).toBe(10);
    const modTitles = asMod.items.map((p) => p.title);
    expect(modTitles).toContain(TITLE.p10);
    expect(modTitles).not.toContain(TITLE.p11);

    const asLinh = await listPosts(ctx.db, { pageSize: 24, page: 1 }, ctx.users.linh);
    expect(asLinh.total).toBe(10);
    const asHa = await listPosts(ctx.db, { pageSize: 24, page: 1 }, ctx.users.ha);
    expect(asHa.total).toBe(9);
  });

  it('phân trang: pageSize=4 cho tổng 9 bài → totalPages=3, trang 3 còn 1 bài', async () => {
    const p1 = await listPosts(ctx.db, { pageSize: 4, page: 1 }, null);
    expect(p1.total).toBe(9);
    expect(p1.items).toHaveLength(4);
    expect(p1.totalPages).toBe(3);
    const p3 = await listPosts(ctx.db, { pageSize: 4, page: 3 }, null);
    expect(p3.items).toHaveLength(1);
    const beyond = await listPosts(ctx.db, { pageSize: 4, page: 99 }, null);
    expect(beyond.items).toHaveLength(0);
    expect(beyond.total).toBe(9);
    const noParams = await listPosts(ctx.db, {} as never, null);
    expect(noParams.page).toBe(1);
    expect(noParams.pageSize).toBe(8);
  });
});

describe('listPosts — tìm kiếm full-text tiếng Việt không dấu & bộ lọc', () => {
  it('tìm "dao ham" (không dấu) ra bài có tiêu đề/nội dung/tag "Đạo hàm"', async () => {
    const res = await listPosts(ctx.db, { pageSize: 24, q: 'dao ham', sort: 'relevant' }, null);
    expect(res.total).toBeGreaterThanOrEqual(1);
    const titles = res.items.map((p) => p.title);
    expect(titles).toContain(TITLE.p1);
    // Bài private/nhóm không lọt vào kết quả của khách
    expect(titles).not.toContain(TITLE.p10);
    expect(titles).not.toContain(TITLE.p11);
    // Tìm theo tag: "ma tran" khớp tag ma-tran của p5, p6
    const maTran = await listPosts(ctx.db, { pageSize: 24, q: 'ma tran' }, null);
    const maTitles = maTran.items.map((p) => p.title);
    expect(maTitles).toContain('Chéo hóa ma trận: khi nào và làm sao?');
    expect(maTitles).toContain('Đề giữa kỳ Đại số tuyến tính – HK1 2025–2026');
    // Không khớp từ khóa rác
    const none = await listPosts(ctx.db, { pageSize: 24, q: 'zzzqqqxyz khongtontai' }, null);
    expect(none.total).toBe(0);
    expect(none.items).toHaveLength(0);
  });

  it('lọc theo môn học, loại đề, độ khó, học kỳ, năm học, loại nội dung', async () => {
    const bySubject = await listPosts(ctx.db, { pageSize: 24, subjectId: gt.id }, null);
    expect(bySubject.total).toBe(4); // p1, p2, p3, p4 (p10 là nhóm, p11 riêng tư)
    expect(bySubject.items.every((p) => p.subject.slug === 'giai-tich-1')).toBe(true);

    const byExam = await listPosts(
      ctx.db,
      { pageSize: 24, subjectId: gt.id, type: 'exam', examType: 'midterm', difficulty: 3, semester: 1, year: '2025-2026' },
      null,
    );
    expect(byExam.items.map((p) => p.title)).toEqual([TITLE.p1]);

    const finalExam = await listPosts(ctx.db, { pageSize: 24, type: 'exam', examType: 'final' }, null);
    expect(finalExam.items.map((p) => p.title).sort()).toEqual(
      ['Đề thi cuối kỳ CTDL & Giải thuật – HK2 2024–2025', 'Đề thi cuối kỳ Giải tích 1 – HK2 2024–2025'].sort(),
    );

    const byChapter = await listPosts(ctx.db, { pageSize: 24, chapterId: gt.chapters[2]!.id }, null);
    expect(byChapter.total).toBeGreaterThanOrEqual(1);
    expect(byChapter.items.every((p) => p.chapter?.id === gt.chapters[2]!.id)).toBe(true);

    const byDifficulty = await listPosts(ctx.db, { pageSize: 24, difficulty: 4 }, null);
    expect(byDifficulty.total).toBe(2);
    expect(byDifficulty.items.every((p) => p.difficulty === 4)).toBe(true);

    const bySemester = await listPosts(ctx.db, { pageSize: 24, semester: 2, year: '2024-2025' }, null);
    expect(bySemester.total).toBe(2);

    const byTag = await listPosts(ctx.db, { pageSize: 24, tag: 'quy-hoach-dong' }, null);
    expect(byTag.items.map((p) => p.title).sort()).toEqual(
      ['Đề thi cuối kỳ CTDL & Giải thuật – HK2 2024–2025', 'Quy hoạch động: Bài toán cái túi 0/1 từ con số 0'].sort(),
    );

    // type='solutions' → chỉ bài đã có lời giải
    const withSolutions = await listPosts(ctx.db, { pageSize: 24, type: 'solutions' }, null);
    expect(withSolutions.total).toBe(8); // p1, p3..p9 (p10 là nhóm)
    expect(withSolutions.items.every((p) => p.solutionCount > 0)).toBe(true);

    const otherSubject = await listPosts(ctx.db, { pageSize: 24, subjectId: dstt.id }, null);
    expect(otherSubject.total).toBe(2);
  });

  it('sắp xếp popular / votes / difficulty / relevant không lỗi và có thứ tự hợp lý', async () => {
    const popular = await listPosts(ctx.db, { pageSize: 24, sort: 'popular' }, null);
    expect(popular.items).toHaveLength(9);
    expect(popular.items[0]?.title).toBe(TITLE.p1);
    const diff = await listPosts(ctx.db, { pageSize: 24, sort: 'difficulty' }, null);
    const diffs = diff.items.map((p) => p.difficulty);
    expect([...diffs].sort((a, b) => b - a)).toEqual(diffs);
    const newest = await listPosts(ctx.db, { pageSize: 24, sort: 'newest' }, null);
    expect(newest.items[0]?.isPinned).toBe(true);
    const votes = await listPosts(ctx.db, { pageSize: 24, sort: 'votes' }, null);
    expect(votes.items).toHaveLength(9);
  });

  it('mine=true chỉ trả bài của chính viewer; guest nhận rỗng; listMyPosts của an gồm cả bài private', async () => {
    const mine = await listPosts(ctx.db, { pageSize: 24, mine: true }, ctx.users.an);
    expect(mine.total).toBe(3);
    expect(mine.items.map((p) => p.title).sort()).toEqual([TITLE.p3, TITLE.p11, 'Quy hoạch động: Bài toán cái túi 0/1 từ con số 0'].sort());
    expect(mine.items.find((p) => p.title === TITLE.p11)?.visibility).toBe('private');

    const mineDuc = await listMyPosts(ctx.db, ctx.users.duc);
    expect(mineDuc.map((p) => p.title)).toContain(TITLE.p12);
    expect(mineDuc.every((p) => p.author.id === ctx.users.duc.id)).toBe(true);

    const mineGuest = await listPosts(ctx.db, { pageSize: 24, mine: true }, null);
    expect(mineGuest.total).toBe(0);
    expect(mineGuest.items).toHaveLength(0);
  });

  it('collectionId lọc đúng bài trong bộ sưu tập của viewer', async () => {
    const [col] = await ctx.db.query<{ id: string }>(
      `SELECT c.id FROM collections c WHERE c.user_id = $1 AND c.name = 'Giữa kỳ Giải tích 1'`,
      [ctx.users.an.id],
    );
    const res = await listPosts(ctx.db, { pageSize: 24, collectionId: col!.id }, ctx.users.an);
    expect(res.total).toBe(4); // p1, p3, p4, p10
    expect(res.items.map((p) => p.title).sort()).toEqual(
      [TITLE.p1, TITLE.p3, 'Đề thi cuối kỳ Giải tích 1 – HK2 2024–2025', TITLE.p10].sort(),
    );
    // Người khác dùng collectionId của an → không có bookmark nào của họ trong collection đó
    const other = await listPosts(ctx.db, { pageSize: 24, collectionId: col!.id }, ctx.users.linh);
    expect(other.total).toBe(0);
    const guest = await listPosts(ctx.db, { pageSize: 24, collectionId: col!.id }, null);
    expect(guest.total).toBe(0);
  });

  it('moderation=pending trả hàng chờ duyệt (cũ nhất trước)', async () => {
    const pending = await listPosts(ctx.db, { pageSize: 24, moderation: 'pending' }, null);
    expect(pending.total).toBe(2);
    // p13 (ha, 9 giờ trước) cũ hơn p12 (duc, 5 giờ trước) nên đứng trước
    expect(pending.items.map((p) => p.title)).toEqual([TITLE.p13, TITLE.p12]);
    expect(pending.items.every((p) => p.status === 'pending')).toBe(true);
  });
});

describe('getPostDetail — kiểm soát truy cập từng loại bài', () => {
  it('bài pending: chỉ tác giả và mod/admin xem được', async () => {
    const p12 = await seededPostId(TITLE.p12);
    expect(await getPostDetail(ctx.db, p12, null)).toBeNull();
    expect(await getPostDetail(ctx.db, p12, ctx.users.an)).toBeNull();
    expect(await getPostDetail(ctx.db, p12, ctx.users.linh)).toBeNull();
    const asAuthor = await getPostDetail(ctx.db, p12, ctx.users.duc);
    expect(asAuthor?.status).toBe('pending');
    expect(asAuthor?.author.id).toBe(ctx.users.duc.id);
    expect((await getPostDetail(ctx.db, p12, ctx.users.mod))?.status).toBe('pending');
    expect((await getPostDetail(ctx.db, p12, ctx.users.admin))?.status).toBe('pending');
  });

  it('bài private: chỉ chủ bài xem được — mod và admin cũng không', async () => {
    const p11 = await seededPostId(TITLE.p11);
    expect(await getPostDetail(ctx.db, p11, null)).toBeNull();
    expect(await getPostDetail(ctx.db, p11, ctx.users.linh)).toBeNull();
    expect(await getPostDetail(ctx.db, p11, ctx.users.mod)).toBeNull();
    expect(await getPostDetail(ctx.db, p11, ctx.users.admin)).toBeNull();
    const own = await getPostDetail(ctx.db, p11, ctx.users.an);
    expect(own?.visibility).toBe('private');
    expect(own?.title).toBe(TITLE.p11);
  });

  it('bài nhóm: thành viên nhóm và mod/admin xem được, người ngoài thì không', async () => {
    const p10 = await seededPostId(TITLE.p10);
    expect(await getPostDetail(ctx.db, p10, null)).toBeNull();
    expect(await getPostDetail(ctx.db, p10, ctx.users.ha)).toBeNull();
    expect((await getPostDetail(ctx.db, p10, ctx.users.an))?.group?.id).toBe(g1);
    expect((await getPostDetail(ctx.db, p10, ctx.users.duc))?.group?.id).toBe(g1);
    expect((await getPostDetail(ctx.db, p10, ctx.users.linh))?.group?.id).toBe(g1);
    expect((await getPostDetail(ctx.db, p10, ctx.users.mod))?.group?.id).toBe(g1);
  });

  it('chi tiết bài công khai: đủ metadata, tags, lời giải, trạng thái học & bookmark của viewer', async () => {
    const p1 = await seededPostId(TITLE.p1);
    const guest = await getPostDetail(ctx.db, p1, null);
    expect(guest).not.toBeNull();
    expect(guest).toMatchObject({
      title: TITLE.p1,
      type: 'exam',
      examType: 'midterm',
      difficulty: 3,
      semester: 1,
      schoolYear: '2025-2026',
      solutionCount: 3,
      versionsCount: 1,
      viewerBookmarked: false,
      viewerStudyStatus: null,
    });
    expect(guest!.tags.map((t) => t.slug)).toEqual(expect.arrayContaining(['de-thi', 'gioi-han', 'dao-ham']));
    expect(guest!.attachments).toHaveLength(1);
    expect(guest!.attachments[0]?.mimeType).toBe('application/pdf');
    expect(guest!.author.email).toBe('mod@vohoc.vn');

    const asAn = await getPostDetail(ctx.db, p1, ctx.users.an);
    expect(asAn?.viewerBookmarked).toBe(true);
    expect(asAn?.viewerStudyStatus).toBe('done');

    const p3 = await seededPostId(TITLE.p3);
    const p3Detail = await getPostDetail(ctx.db, p3, null);
    expect(p3Detail?.versionsCount).toBe(2);
    expect(p3Detail?.solutionCount).toBe(2);

    expect(await getPostDetail(ctx.db, '00000000-0000-4000-8000-000000000000', null)).toBeNull();
  });
});

describe('createPost — auto-moderation, privacy, tags, version v1', () => {
  it('user chưa đủ tin cậy (ha, 0 bài published): bài công khai → pending; bài private → published ngay', async () => {
    const pub = await createPost(
      ctx.db,
      ctx.users.ha,
      input({
        title: 'Bài đầu tiên của Hà cần kiểm duyệt',
        tagNames: ['#Giới hạn', 'giới  hạn', 'Đạo hàm'],
        semester: 1,
        schoolYear: '2025-2026',
        examType: 'midterm',
        difficulty: 4,
      }),
    );
    expect(pub.post).toMatchObject({ status: 'pending', visibility: 'public', pending: true });

    const created = await getPostDetail(ctx.db, pub.post.id, null);
    expect(created).toBeNull(); // khách không thấy bài pending
    const own = await getPostDetail(ctx.db, pub.post.id, ctx.users.ha);
    expect(own?.status).toBe('pending');
    expect(own?.publishedAt).toBeNull();
    expect(own?.tags.map((t) => t.name).sort()).toEqual(['Giới hạn', 'Đạo hàm'].sort());
    expect(own?.versionsCount).toBe(1);

    // Tag mới "Đạo hàm" được tái sử dụng (không tạo trùng)
    const [tagRow] = await ctx.db.query<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM tags WHERE slug = 'dao-ham'`);
    expect(tagRow?.cnt).toBe(1);

    const priv = await createPost(
      ctx.db,
      ctx.users.ha,
      input({ title: 'Ghi chú riêng của Hà không cần duyệt', visibility: 'private' }),
    );
    expect(priv.post).toMatchObject({ status: 'published', visibility: 'private', pending: false });
    expect((await getPostDetail(ctx.db, priv.post.id, ctx.users.ha))?.status).toBe('published');
    expect(await getPostDetail(ctx.db, priv.post.id, ctx.users.an)).toBeNull();
    expect(await getPostDetail(ctx.db, priv.post.id, ctx.users.mod)).toBeNull();
  });

  it('ngưỡng tin cậy: đủ 2 bài published thì bài công khai tiếp theo tự published', async () => {
    // ha hiện có 0 bài published → duyệt 2 bài pending đầu tiên của ha
    const first = await createPost(ctx.db, ctx.users.ha, input({ title: 'Bài tự do thứ nhất của Hà' }));
    const second = await createPost(ctx.db, ctx.users.ha, input({ title: 'Bài tự do thứ hai của Hà' }));
    expect(first.post.status).toBe('pending');
    expect(second.post.status).toBe('pending');

    await moderatePost(ctx.db, first.post.id, ctx.users.mod, 'approve');
    const third = await createPost(ctx.db, ctx.users.ha, input({ title: 'Bài tự do thứ ba của Hà' }));
    expect(third.post.status).toBe('pending'); // mới có 1 bài published

    await moderatePost(ctx.db, second.post.id, ctx.users.mod, 'approve');
    const fourth = await createPost(ctx.db, ctx.users.ha, input({ title: 'Bài tự do thứ tư của Hà' }));
    expect(fourth.post.status).toBe('published'); // đã đủ 2 bài published
    expect((await getPostDetail(ctx.db, fourth.post.id, null))?.status).toBe('published');
  });

  it('an (đã đủ tin cậy) và moderator đăng bài công khai → published ngay', async () => {
    const asAn = await createPost(ctx.db, ctx.users.an, input({ title: 'Bài công khai mới của An' }));
    expect(asAn.post.status).toBe('published');
    const asMod = await createPost(ctx.db, ctx.users.mod, input({ title: 'Bài công khai mới của Mod' }));
    expect(asMod.post.status).toBe('published');
    // duc vẫn chưa đủ tin cậy → pending
    const asDuc = await createPost(ctx.db, ctx.users.duc, input({ title: 'Bài công khai mới của Đức' }));
    expect(asDuc.post.status).toBe('pending');
  });

  it('bài nhóm: thành viên nhóm đăng được, người ngoài nhóm bị chặn 403', async () => {
    const ok = await createPost(
      ctx.db,
      ctx.users.an,
      input({ title: 'Đề nhóm K65 mới do An đăng', visibility: 'group', groupId: g1 }),
    );
    expect(ok.post).toMatchObject({ status: 'published', visibility: 'group' });
    const detail = await getPostDetail(ctx.db, ok.post.id, ctx.users.linh);
    expect(detail?.group?.id).toBe(g1);
    expect(await getPostDetail(ctx.db, ok.post.id, ctx.users.ha)).toBeNull();

    // ha không thuộc nhóm K65
    await expectAppError(
      () => createPost(ctx.db, ctx.users.ha, input({ title: 'Bài nhóm trái phép của Hà', visibility: 'group', groupId: g1 })),
      'FORBIDDEN',
      403,
    );
  });

  it('chặn môn học không tồn tại và chương không thuộc môn (422)', async () => {
    const badSubject = await expectAppError(
      () => createPost(ctx.db, ctx.users.an, input({ subjectId: '00000000-0000-4000-8000-000000000000' })),
      'VALIDATION_ERROR',
      422,
    );
    expect(badSubject.details).toEqual([expect.objectContaining({ path: 'subjectId' })]);

    const badChapter = await expectAppError(
      () => createPost(ctx.db, ctx.users.an, input({ subjectId: gt.id, chapterId: dstt.chapters[0]!.id })),
      'VALIDATION_ERROR',
      422,
    );
    expect(badChapter.details).toEqual([expect.objectContaining({ path: 'chapterId' })]);
  });
});

describe('updatePost — quyền tác giả, versioning, rejected → pending', () => {
  it('chỉ tác giả được sửa (mod/admin cũng không), bài không tồn tại 404', async () => {
    const p2 = await seededPostId(TITLE.p2); // của mod
    await expectAppError(() => updatePost(ctx.db, p2, ctx.users.an, postUpdateSchema.parse({ title: 'Sửa hộ tiêu đề bài của mod' })), 'FORBIDDEN', 403);
    await expectAppError(() => updatePost(ctx.db, p2, ctx.users.linh, postUpdateSchema.parse({ title: 'Sửa hộ tiêu đề bài của mod' })), 'FORBIDDEN', 403);
    await expectAppError(() => updatePost(ctx.db, p2, ctx.users.admin, postUpdateSchema.parse({ title: 'Admin sửa hộ tiêu đề' })), 'FORBIDDEN', 403);
    await expectAppError(
      () => updatePost(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.mod, postUpdateSchema.parse({ title: 'Không tồn tại' })),
      'NOT_FOUND',
      404,
    );
    // mod tự sửa bài của mình thì được
    const own = await updatePost(ctx.db, p2, ctx.users.mod, postUpdateSchema.parse({ title: 'Giới hạn hàm số: 12 dạng bài và cách chọn hướng giải (bản cập nhật)' }));
    expect(own.status).toBe('published');
  });

  it('mỗi lần sửa nội dung/metadata tăng version; sửa không thay đổi gì thì không tạo version mới', async () => {
    const p3 = await seededPostId(TITLE.p3); // của an, đã có 2 version
    const before = await getPostVersions(ctx.db, p3, null);
    expect(before.map((v) => v.version)).toEqual([2, 1]);
    expect(before[0]?.isCurrent).toBe(true);
    expect(before[1]?.isCurrent).toBe(false);
    expect(before[0]?.metadata.note).toBe('Bổ sung bài 5 (tích phân có cận) và mẹo LIATE');

    const newBody = 'Nội dung cập nhật: bổ sung lời giải chi tiết cho cả 5 bài.';
    const res = await updatePost(
      ctx.db,
      p3,
      ctx.users.an,
      postUpdateSchema.parse({ bodyMd: newBody, difficulty: 4, editNote: 'Cập nhật lời giải chi tiết' }),
    );
    expect(res.status).toBe('published');
    const after = await getPostVersions(ctx.db, p3, null);
    expect(after.map((v) => v.version)).toEqual([3, 2, 1]);
    expect(after[0]).toMatchObject({ isCurrent: true, bodyMd: newBody, editorName: expect.any(String) });
    expect(after[0]?.metadata.note).toBe('Cập nhật lời giải chi tiết');
    expect(after[0]?.metadata.difficulty).toBe(4);
    expect((await getPostDetail(ctx.db, p3, null))?.difficulty).toBe(4);

    // Không truyền gì thay đổi → không thêm version
    await updatePost(ctx.db, p3, ctx.users.an, postUpdateSchema.parse({}));
    expect((await getPostVersions(ctx.db, p3, null)).map((v) => v.version)).toEqual([3, 2, 1]);

    // Đổi tag không tạo version mới nhưng cập nhật tag
    await updatePost(ctx.db, p3, ctx.users.an, postUpdateSchema.parse({ tagNames: ['Tích phân', 'Từng phần'] }));
    const detail = await getPostDetail(ctx.db, p3, null);
    expect(detail?.tags.map((t) => t.name).sort()).toEqual(['Tích phân', 'Từng phần'].sort());
    expect((await getPostVersions(ctx.db, p3, null)).map((v) => v.version)).toEqual([3, 2, 1]);
  });

  it('bài bị rejected khi tác giả sửa sẽ quay lại pending; bài bị hidden giữ nguyên hidden', async () => {
    const created = await createPost(ctx.db, ctx.users.duc, input({ title: 'Bài của Đức sẽ bị từ chối rồi sửa lại' }));
    expect(created.post.status).toBe('pending');
    await moderatePost(ctx.db, created.post.id, ctx.users.mod, 'reject', 'Thiếu nguồn tham khảo');
    expect((await loadStatus(created.post.id))).toBe('rejected');

    const edited = await updatePost(
      ctx.db,
      created.post.id,
      ctx.users.duc,
      postUpdateSchema.parse({ bodyMd: 'Đã bổ sung nguồn tham khảo đầy đủ.', editNote: 'Bổ sung nguồn' }),
    );
    expect(edited.status).toBe('pending');
    expect(await loadStatus(created.post.id)).toBe('pending');
    const versions = await getPostVersions(ctx.db, created.post.id, ctx.users.duc);
    expect(versions.map((v) => v.version)).toEqual([2, 1]);

    const hidden = await createPost(ctx.db, ctx.users.duc, input({ title: 'Bài của Đức sẽ bị ẩn' }));
    await moderatePost(ctx.db, hidden.post.id, ctx.users.mod, 'approve');
    await moderatePost(ctx.db, hidden.post.id, ctx.users.mod, 'hide', 'Nội dung trùng lặp');
    expect(await loadStatus(hidden.post.id)).toBe('hidden');
    const editedHidden = await updatePost(
      ctx.db,
      hidden.post.id,
      ctx.users.duc,
      postUpdateSchema.parse({ bodyMd: 'Đã chỉnh sửa nhưng vẫn bị ẩn.' }),
    );
    expect(editedHidden.status).toBe('hidden');
  });

  it('đổi visibility sang group phải là thành viên nhóm; đổi sang private thì mod không xem được nữa', async () => {
    const created = await createPost(ctx.db, ctx.users.an, input({ title: 'Bài công khai sắp chuyển thành riêng tư' }));
    await expectAppError(
      () => updatePost(ctx.db, created.post.id, ctx.users.an, postUpdateSchema.parse({ visibility: 'group' })),
      'VALIDATION_ERROR',
      422,
    );
    await expectAppError(
      () =>
        updatePost(
          ctx.db,
          created.post.id,
          ctx.users.ha,
          postUpdateSchema.parse({ visibility: 'group', groupId: g1 }),
        ),
      'FORBIDDEN',
      403,
    );
    const asGroup = await updatePost(ctx.db, created.post.id, ctx.users.an, postUpdateSchema.parse({ visibility: 'group', groupId: g1 }));
    expect(asGroup.status).toBe('published');
    expect(await getPostDetail(ctx.db, created.post.id, ctx.users.ha)).toBeNull();
    expect(await getPostDetail(ctx.db, created.post.id, ctx.users.linh)).not.toBeNull();

    await updatePost(ctx.db, created.post.id, ctx.users.an, postUpdateSchema.parse({ visibility: 'private' }));
    expect(await getPostDetail(ctx.db, created.post.id, ctx.users.linh)).toBeNull();
    expect(await getPostDetail(ctx.db, created.post.id, ctx.users.mod)).toBeNull();
    expect(await getPostDetail(ctx.db, created.post.id, ctx.users.an)).not.toBeNull();
  });
});

describe('getPostVersions — kiểm soát quyền xem lịch sử', () => {
  it('chặn người không được xem bài (private/pending/nhóm) và trả NOT_FOUND', async () => {
    const p11 = await seededPostId(TITLE.p11);
    const p12 = await seededPostId(TITLE.p12);
    const p10 = await seededPostId(TITLE.p10);
    await expectAppError(() => getPostVersions(ctx.db, p11, ctx.users.linh), 'NOT_FOUND', 404);
    await expectAppError(() => getPostVersions(ctx.db, p11, ctx.users.mod), 'NOT_FOUND', 404);
    await expectAppError(() => getPostVersions(ctx.db, p12, null), 'NOT_FOUND', 404);
    await expectAppError(() => getPostVersions(ctx.db, p12, ctx.users.an), 'NOT_FOUND', 404);
    await expectAppError(() => getPostVersions(ctx.db, p10, ctx.users.ha), 'NOT_FOUND', 404);
    const okDuc = await getPostVersions(ctx.db, p12, ctx.users.duc);
    expect(okDuc).toHaveLength(1);
    const okAn = await getPostVersions(ctx.db, p11, ctx.users.an);
    expect(okAn).toHaveLength(1);
  });
});

async function loadStatus(postId: string): Promise<string> {
  const [row] = await ctx.db.query<{ status: string }>('SELECT status FROM posts WHERE id = $1', [postId]);
  return row?.status ?? '';
}

// Giữ tham chiếu để tránh cảnh báo biến không dùng
export type _Users = SessionUser;
