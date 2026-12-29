import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  cleanupExpiredUploads,
  finalizeUpload,
  getFileForViewer,
  handleLocalUpload,
  presignUpload,
} from '@/lib/services/uploads';
import { createPost, getPostDetail, updatePost } from '@/lib/services/posts';
import { createSolution, deleteSolution } from '@/lib/services/solutions';
import { listSubjects } from '@/lib/services/subjects';
import type { Attachment, SessionUser } from '@/lib/types';

let ctx: TestContext;
let png: Uint8Array;
let subjectId: string;
let chapterId: string | null;

beforeAll(async () => {
  ctx = await setupTestDb();
  png = new Uint8Array(await fs.readFile(path.join(process.cwd(), 'seed-assets', 'loi-giai-cau-3.png')));
  const subjects = await listSubjects(ctx.db);
  subjectId = subjects.find((s) => s.slug === 'giai-tich-1')!.id;
  chapterId = null;
});

afterAll(async () => {
  await ctx.cleanup();
});

interface Presigned {
  uploadId: string;
  token: string;
  expires: number;
  uploadUrl: string;
  fileName: string;
}

async function presign(user: SessionUser, bytes: Uint8Array, mimeType = 'image/png', fileName = 'anh-minh-hoa.png'): Promise<Presigned> {
  const result = await presignUpload(ctx.db, user, { fileName, mimeType, sizeBytes: bytes.length });
  const url = new URL(result.uploadUrl, 'http://localhost');
  return {
    uploadId: result.uploadId,
    token: url.searchParams.get('token') ?? '',
    expires: Number(url.searchParams.get('expires')),
    uploadUrl: result.uploadUrl,
    fileName: result.fileName,
  };
}

async function uploadAndFinalize(
  user: SessionUser,
  bytes: Uint8Array,
  mimeType = 'image/png',
  fileName = 'anh-minh-hoa.png',
): Promise<{ uploadId: string; attachment: Attachment; presigned: Presigned }> {
  const presigned = await presign(user, bytes, mimeType, fileName);
  await handleLocalUpload(ctx.db, {
    uploadId: presigned.uploadId,
    token: presigned.token,
    expires: presigned.expires,
    contentType: mimeType,
    bytes,
  });
  const { attachment } = await finalizeUpload(ctx.db, presigned.uploadId, user);
  return { uploadId: presigned.uploadId, attachment, presigned };
}

async function postInput(user: SessionUser, extra: Partial<Parameters<typeof createPost>[2]> = {}) {
  return {
    title: 'Bài tập giới hạn cần đính kèm ảnh minh họa',
    bodyMd: 'Đề bài có hình vẽ kèm theo.',
    subjectId,
    chapterId,
    type: 'problem' as const,
    visibility: 'public' as const,
    groupId: null,
    examType: null,
    difficulty: 2,
    semester: null,
    schoolYear: null,
    tagNames: [],
    attachmentIds: [],
    ...extra,
  };
}

describe('presign: allowlist MIME + giới hạn dung lượng + tên tệp', () => {
  it('tạo phiên upload local với URL PUT được ký HMAC và bản ghi pending', async () => {
    const res = await presignUpload(ctx.db, ctx.users.ha, {
      fileName: 'C:\\Users\\ha\\Ảnh   minh họa.PNG',
      mimeType: 'IMAGE/PNG',
      sizeBytes: png.length,
    });
    expect(res.uploadId).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.method).toBe('PUT');
    expect(res.fileName).toBe('Ảnh minh họa.PNG');
    expect(res.uploadUrl.startsWith(`/api/uploads/local/${res.uploadId}?`)).toBe(true);
    expect(res.headers['Content-Type']).toBe('image/png');
    expect(res.maxSizeBytes).toBe(8 * 1024 * 1024);
    const url = new URL(res.uploadUrl, 'http://localhost');
    expect(url.searchParams.get('token')).toMatch(/^[0-9a-f]{64}$/);
    expect(Number(url.searchParams.get('expires'))).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const [row] = await ctx.db.query<{ status: string; kind: string; mimeType: string; storageKey: string }>(
      'SELECT status, kind, mime_type AS "mimeType", storage_key AS "storageKey" FROM attachments WHERE id = $1',
      [res.uploadId],
    );
    expect(row).toMatchObject({ status: 'pending', kind: 'image', mimeType: 'image/png' });
    expect(row?.storageKey).toBe(`${res.uploadId}.png`);
  });

  it('từ chối MIME ngoài allowlist (415) và tệp quá lớn (413) và tệp rỗng', async () => {
    await expectAppError(
      () => presignUpload(ctx.db, ctx.users.ha, { fileName: 'x.html', mimeType: 'text/html', sizeBytes: 100 }),
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
    await expectAppError(
      () => presignUpload(ctx.db, ctx.users.ha, { fileName: 'x.svg', mimeType: 'image/svg+xml', sizeBytes: 100 }),
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
    await expectAppError(
      () => presignUpload(ctx.db, ctx.users.ha, { fileName: 'big.png', mimeType: 'image/png', sizeBytes: 8 * 1024 * 1024 + 1 }),
      'FILE_TOO_LARGE',
      413,
    );
    await expectAppError(
      () => presignUpload(ctx.db, ctx.users.ha, { fileName: 'big.pdf', mimeType: 'application/pdf', sizeBytes: 26 * 1024 * 1024 }),
      'FILE_TOO_LARGE',
      413,
    );
    const okPdf = await presignUpload(ctx.db, ctx.users.ha, {
      fileName: 'de-thi.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 25 * 1024 * 1024,
    });
    expect(okPdf.maxSizeBytes).toBe(25 * 1024 * 1024);
    await expectAppError(
      () => presignUpload(ctx.db, ctx.users.ha, { fileName: 'empty.png', mimeType: 'image/png', sizeBytes: 0 }),
      'VALIDATION_ERROR',
      422,
    );
  });
});

describe('PUT local + finalize: kiểm tra chữ ký, hạn, Content-Type, kích thước, magic bytes', () => {
  it('luồng thành công: ghi file vào storage, chuyển ready, finalize trả metadata (idempotent)', async () => {
    const p = await presign(ctx.users.ha, png);
    const put = await handleLocalUpload(ctx.db, {
      uploadId: p.uploadId,
      token: p.token,
      expires: p.expires,
      contentType: 'image/png',
      bytes: png,
    });
    expect(put).toEqual({ ok: true, uploadId: p.uploadId });

    const key = `${p.uploadId}.png`;
    const stored = await fs.readFile(path.join(ctx.storageDir, key));
    expect(stored.length).toBe(png.length);
    expect(stored.equals(Buffer.from(png))).toBe(true);

    const fin = await finalizeUpload(ctx.db, p.uploadId, ctx.users.ha);
    expect(fin.attachment).toMatchObject({
      id: p.uploadId,
      fileName: 'anh-minh-hoa.png',
      mimeType: 'image/png',
      sizeBytes: png.length,
      kind: 'image',
      url: `/api/files/${p.uploadId}`,
    });
    // Gọi lại finalize vẫn trả cùng attachment
    const again = await finalizeUpload(ctx.db, p.uploadId, ctx.users.ha);
    expect(again.attachment.id).toBe(p.uploadId);
  });

  it('từ chối chữ ký sai (403) và URL hết hạn (410)', async () => {
    const p = await presign(ctx.users.ha, png);
    const base = { uploadId: p.uploadId, expires: p.expires, contentType: 'image/png', bytes: png };
    await expectAppError(() => handleLocalUpload(ctx.db, { ...base, token: 'a'.repeat(64) }), 'FORBIDDEN', 403);
    await expectAppError(
      () => handleLocalUpload(ctx.db, { ...base, token: 'khong-phai-hex' }),
      'FORBIDDEN',
      403,
    );
    // Sửa expires trên URL → chữ ký không còn khớp
    await expectAppError(
      () => handleLocalUpload(ctx.db, { ...base, token: p.token, expires: p.expires + 60 }),
      'FORBIDDEN',
      403,
    );
    // Đúng hạn chữ ký nhưng thời gian hiện tại đã quá expires → 410
    await expectAppError(
      () => handleLocalUpload(ctx.db, { ...base, token: p.token, nowSeconds: p.expires + 1 }),
      'UPLOAD_EXPIRED',
      410,
    );
    // Phiên vẫn còn pending (chưa bị dùng bởi các request lỗi phía trên)
    const ok = await handleLocalUpload(ctx.db, { ...base, token: p.token, nowSeconds: p.expires - 5 });
    expect(ok.ok).toBe(true);
  });

  it('từ chối ID không tồn tại / sai định dạng (404)', async () => {
    await expectAppError(
      () =>
        handleLocalUpload(ctx.db, {
          uploadId: '00000000-0000-4000-8000-000000000000',
          token: 'a'.repeat(64),
          expires: Math.floor(Date.now() / 1000) + 600,
          contentType: 'image/png',
          bytes: png,
        }),
      'NOT_FOUND',
      404,
    );
  });

  it('từ chối Content-Type header không khớp khai báo (415)', async () => {
    const p = await presign(ctx.users.ha, png);
    await expectAppError(
      () =>
        handleLocalUpload(ctx.db, {
          uploadId: p.uploadId,
          token: p.token,
          expires: p.expires,
          contentType: 'application/pdf',
          bytes: png,
        }),
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
    // Chấp nhận Content-Type có charset (với text/plain)
  });

  it('từ chối kích thước thực khác khai báo (400)', async () => {
    const p = await presign(ctx.users.ha, png);
    const shorter = png.slice(0, png.length - 1);
    await expectAppError(
      () =>
        handleLocalUpload(ctx.db, {
          uploadId: p.uploadId,
          token: p.token,
          expires: p.expires,
          contentType: 'image/png',
          bytes: shorter,
        }),
      'BAD_REQUEST',
      400,
    );
    // Phiên vẫn pending → upload đúng vẫn được
    const ok = await handleLocalUpload(ctx.db, {
      uploadId: p.uploadId,
      token: p.token,
      expires: p.expires,
      contentType: 'image/png',
      bytes: png,
    });
    expect(ok.ok).toBe(true);
  });

  it('chặn file giả mạo Content-Type (magic bytes sai → 415) dù khai báo đúng size', async () => {
    const fake = new TextEncoder().encode('%PDF-1.7\n<script>alert(1)</script>');
    const p = await presign(ctx.users.ha, fake, 'image/png', 'fake.png');
    await expectAppError(
      () =>
        handleLocalUpload(ctx.db, {
          uploadId: p.uploadId,
          token: p.token,
          expires: p.expires,
          contentType: 'image/png',
          bytes: fake,
        }),
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
    // Không có file nào được ghi xuống storage
    await expect(fs.access(path.join(ctx.storageDir, `${p.uploadId}.png`))).rejects.toThrow();
  });

  it('text/plain hợp lệ qua magic bytes, file rỗng/không phải UTF-8 bị chặn', async () => {
    const txt = new TextEncoder().encode('Ghi chú giới hạn hàm số\n');
    const p = await presign(ctx.users.ha, txt, 'text/plain', 'ghi-chu.txt');
    expect(p.fileName).toBe('ghi-chu.txt');
    const ok = await handleLocalUpload(ctx.db, {
      uploadId: p.uploadId,
      token: p.token,
      expires: p.expires,
      contentType: 'text/plain; charset=utf-8',
      bytes: txt,
    });
    expect(ok.ok).toBe(true);
    const bad = new Uint8Array([0x41, 0x00, 0x42]);
    const p2 = await presign(ctx.users.ha, bad, 'text/plain', 'nul.txt');
    await expectAppError(
      () =>
        handleLocalUpload(ctx.db, {
          uploadId: p2.uploadId,
          token: p2.token,
          expires: p2.expires,
          contentType: 'text/plain',
          bytes: bad,
        }),
      'UNSUPPORTED_MEDIA_TYPE',
      415,
    );
  });

  it('không cho tái sử dụng phiên upload đã ready (409)', async () => {
    const p = await presign(ctx.users.ha, png);
    await handleLocalUpload(ctx.db, {
      uploadId: p.uploadId,
      token: p.token,
      expires: p.expires,
      contentType: 'image/png',
      bytes: png,
    });
    await expectAppError(
      () =>
        handleLocalUpload(ctx.db, {
          uploadId: p.uploadId,
          token: p.token,
          expires: p.expires,
          contentType: 'image/png',
          bytes: png,
        }),
      'UPLOAD_NOT_READY',
      409,
    );
  });

  it('finalize: chỉ chủ phiên; chưa PUT thì 409; phiên hết hạn thì 410', async () => {
    const p = await presign(ctx.users.ha, png);
    await expectAppError(() => finalizeUpload(ctx.db, p.uploadId, ctx.users.ha), 'UPLOAD_NOT_READY', 409);
    await expectAppError(() => finalizeUpload(ctx.db, p.uploadId, ctx.users.an), 'NOT_FOUND', 404);
    await expectAppError(
      () => finalizeUpload(ctx.db, '00000000-0000-4000-8000-000000000000', ctx.users.ha),
      'NOT_FOUND',
      404,
    );

    await handleLocalUpload(ctx.db, {
      uploadId: p.uploadId,
      token: p.token,
      expires: p.expires,
      contentType: 'image/png',
      bytes: png,
    });
    await ctx.db.query(`UPDATE attachments SET expires_at = now() - interval '1 minute' WHERE id = $1`, [p.uploadId]);
    // status đã ready → finalize trả lại attachment (idempotent)
    const ready = await finalizeUpload(ctx.db, p.uploadId, ctx.users.ha);
    expect(ready.attachment.id).toBe(p.uploadId);

    const p2 = await presign(ctx.users.ha, png);
    await ctx.db.query(`UPDATE attachments SET expires_at = now() - interval '1 minute' WHERE id = $1`, [p2.uploadId]);
    await expectAppError(() => finalizeUpload(ctx.db, p2.uploadId, ctx.users.ha), 'UPLOAD_EXPIRED', 410);
  });

  it('cleanupExpiredUploads chuyển phiên pending quá hạn sang orphan', async () => {
    const p = await presign(ctx.users.ha, png);
    await ctx.db.query(`UPDATE attachments SET expires_at = now() - interval '1 minute' WHERE id = $1`, [p.uploadId]);
    const cleaned = await cleanupExpiredUploads(ctx.db);
    expect(cleaned).toBeGreaterThanOrEqual(1);
    const [row] = await ctx.db.query<{ status: string }>('SELECT status FROM attachments WHERE id = $1', [p.uploadId]);
    expect(row?.status).toBe('orphan');
    await expectAppError(() => finalizeUpload(ctx.db, p.uploadId, ctx.users.ha), 'UPLOAD_NOT_READY', 409);
  });
});

describe('gắn attachment vào bài đăng / lời giải + kiểm soát quyền xem file', () => {
  it('gắn file vào bài mới, chặn tái sử dụng và file của người khác', async () => {
    const { uploadId, attachment } = await uploadAndFinalize(ctx.users.ha, png);
    const created = await createPost(ctx.db, ctx.users.ha, await postInput(ctx.users.ha, { attachmentIds: [uploadId] }));
    expect(created.post.status).toBe('pending');
    const detail = await getPostDetail(ctx.db, created.post.id, ctx.users.ha);
    expect(detail?.attachments).toHaveLength(1);
    expect(detail?.attachments[0]).toMatchObject({ id: uploadId, fileName: attachment.fileName, mimeType: 'image/png' });

    // Dùng lại file đã gắn → lỗi validation
    await expectAppError(
      async () => createPost(ctx.db, ctx.users.ha, await postInput(ctx.users.ha, { attachmentIds: [uploadId] })),
      'VALIDATION_ERROR',
      422,
    );
    // File của người khác (chưa gắn) → lỗi validation
    const other = await uploadAndFinalize(ctx.users.ha, png, 'image/png', 'khac.png');
    await expectAppError(
      async () => createPost(ctx.db, ctx.users.duc, await postInput(ctx.users.duc, { attachmentIds: [other.uploadId] })),
      'VALIDATION_ERROR',
      422,
    );
    // File mới presign, chưa PUT/finalize (status 'pending') → lỗi validation khi gắn
    const pending = await presign(ctx.users.ha, png);
    await expectAppError(
      async () => createPost(ctx.db, ctx.users.ha, await postInput(ctx.users.ha, { attachmentIds: [pending.uploadId] })),
      'VALIDATION_ERROR',
      422,
    );
  });

  it('quyền xem file theo quyền xem bài: pending chỉ tác giả; sau khi duyệt công khai; private chỉ tác giả (mod cũng không)', async () => {
    const { uploadId } = await uploadAndFinalize(ctx.users.ha, png);
    const created = await createPost(ctx.db, ctx.users.ha, await postInput(ctx.users.ha, { attachmentIds: [uploadId] }));

    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.ha)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, null)).toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.an)).toBeNull();
    // Mod xem được file của bài pending để kiểm duyệt
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.mod)).not.toBeNull();

    await ctx.db.query(`UPDATE posts SET status = 'published', published_at = now() WHERE id = $1`, [created.post.id]);
    const asGuest = await getFileForViewer(ctx.db, uploadId, null);
    expect(asGuest).toMatchObject({ id: uploadId, inline: true, mimeType: 'image/png', kind: 'image' });

    // Bài private của an
    const priv = await uploadAndFinalize(ctx.users.an, png, 'image/png', 'rieng-tu.png');
    const privPost = await createPost(
      ctx.db,
      ctx.users.an,
      await postInput(ctx.users.an, { visibility: 'private', attachmentIds: [priv.uploadId], title: 'Bài riêng tư có ảnh minh họa' }),
    );
    expect(privPost.post.status).toBe('published');
    expect(await getFileForViewer(ctx.db, priv.uploadId, ctx.users.an)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, priv.uploadId, null)).toBeNull();
    expect(await getFileForViewer(ctx.db, priv.uploadId, ctx.users.linh)).toBeNull();
    expect(await getFileForViewer(ctx.db, priv.uploadId, ctx.users.mod)).toBeNull();
    expect(await getFileForViewer(ctx.db, priv.uploadId, ctx.users.admin)).toBeNull();
  });

  it('file trong bài nhóm: chỉ thành viên nhóm (và mod) xem được', async () => {
    // Nhóm K65 (g1) có thành viên: an (owner), linh, duc, mod. ha không thuộc nhóm.
    const groups = await ctx.db.query<{ id: string }>(`SELECT id FROM groups WHERE slug = 'k65-giai-tich-1-clc'`);
    const g1 = groups[0]!.id;
    // linh là thành viên đã đủ tin cậy (≥2 bài published) nên bài nhóm được published ngay.
    const { uploadId } = await uploadAndFinalize(ctx.users.linh, png, 'image/png', 'noi-bo.png');
    const created = await createPost(
      ctx.db,
      ctx.users.linh,
      await postInput(ctx.users.linh, {
        visibility: 'group',
        groupId: g1,
        attachmentIds: [uploadId],
        title: 'Đề nội bộ nhóm K65 có ảnh đính kèm',
      }),
    );
    expect(created.post.status).toBe('published');
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.linh)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.duc)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.an)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.ha)).toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, null)).toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.mod)).not.toBeNull();
  });

  it('updatePost đồng bộ attachment: bỏ file cũ (orphan), thêm file mới', async () => {
    const first = await uploadAndFinalize(ctx.users.an, png, 'image/png', 'hinh-1.png');
    const second = await uploadAndFinalize(ctx.users.an, png, 'image/png', 'hinh-2.png');
    const created = await createPost(ctx.db, ctx.users.an, await postInput(ctx.users.an, { attachmentIds: [first.uploadId] }));
    expect(created.post.status).toBe('published');

    await updatePost(ctx.db, created.post.id, ctx.users.an, { attachmentIds: [second.uploadId] });
    const detail = await getPostDetail(ctx.db, created.post.id, ctx.users.an);
    expect(detail?.attachments.map((a) => a.id)).toEqual([second.uploadId]);
    const [oldRow] = await ctx.db.query<{ status: string; postId: string | null }>(
      'SELECT status, post_id AS "postId" FROM attachments WHERE id = $1',
      [first.uploadId],
    );
    expect(oldRow).toEqual({ status: 'orphan', postId: null });
    expect(await getFileForViewer(ctx.db, first.uploadId, ctx.users.an)).toBeNull();

    // Bỏ hết file
    await updatePost(ctx.db, created.post.id, ctx.users.an, { attachmentIds: [] });
    expect((await getPostDetail(ctx.db, created.post.id, ctx.users.an))?.attachments).toHaveLength(0);
  });

  it('file của lời giải bị ẩn: chỉ tác giả lời giải và mod xem được', async () => {
    const all = await ctx.db.query<{ id: string; authorId: string }>(
      `SELECT id, author_id AS "authorId" FROM posts WHERE title LIKE 'Đề thi giữa kỳ Giải tích 1%'`,
    );
    const postId = all[0]!.id;
    const { uploadId } = await uploadAndFinalize(ctx.users.duc, png, 'image/png', 'loi-giai.png');
    const created = await createSolution(ctx.db, postId, ctx.users.duc, {
      title: 'Lời giải có hình vẽ',
      bodyMd: 'Chi tiết lời giải kèm hình.',
      attachmentIds: [uploadId],
    });
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.an)).not.toBeNull();
    const sols = await ctx.db.query<{ attachmentId: string }>(
      'SELECT id AS "attachmentId" FROM attachments WHERE solution_id = $1',
      [created.solution.id],
    );
    expect(sols).toHaveLength(1);

    await deleteSolution(ctx.db, created.solution.id, ctx.users.mod);
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.an)).toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, null)).toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.mod)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, uploadId, ctx.users.duc)).not.toBeNull();
  });
});
