import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import {
  finalizeUpload,
  getFileForViewer,
  handleDbUpload,
  handleLocalUpload,
  presignUpload,
} from '@/lib/services/uploads';
import { createPost, getPostDetail } from '@/lib/services/posts';
import { listSubjects } from '@/lib/services/subjects';
import { readDbBlob, statDbBlob } from '@/lib/storage';
import { postCreateSchema } from '@/lib/validation';
import type { SessionUser } from '@/lib/types';

/**
 * STORAGE_DRIVER=db: bytes lưu trong bảng file_blobs (PostgreSQL) — dùng cho Vercel/serverless.
 * Cùng quy trình presign → PUT (HMAC token) → finalize → gắn attachmentId → xem file có kiểm tra quyền.
 */
let ctx: TestContext;
let png: Uint8Array;
let subjectId: string;

interface PresignedDb {
  uploadId: string;
  token: string;
  expires: number;
  uploadUrl: string;
  storageKey: string;
}

async function presignDb(user: SessionUser, bytes: Uint8Array, mimeType = 'image/png', fileName = 'anh-db.png'): Promise<PresignedDb> {
  const res = await presignUpload(ctx.db, user, { fileName, mimeType, sizeBytes: bytes.length });
  const url = new URL(res.uploadUrl, 'http://localhost');
  const [row] = await ctx.db.query<{ storageKey: string }>('SELECT storage_key AS "storageKey" FROM attachments WHERE id = $1', [res.uploadId]);
  return {
    uploadId: res.uploadId,
    token: url.searchParams.get('token') ?? '',
    expires: Number(url.searchParams.get('expires')),
    uploadUrl: res.uploadUrl,
    storageKey: row?.storageKey ?? '',
  };
}

function uploadParams(p: PresignedDb, bytes: Uint8Array, mimeType = 'image/png') {
  return { uploadId: p.uploadId, token: p.token, expires: p.expires, contentType: mimeType, bytes };
}

beforeAll(async () => {
  ctx = await setupTestDb();
  process.env.STORAGE_DRIVER = 'db';
  png = new Uint8Array(await fs.readFile(path.join(process.cwd(), 'seed-assets', 'loi-giai-cau-3.png')));
  const subjects = await listSubjects(ctx.db);
  subjectId = subjects.find((s) => s.slug === 'giai-tich-1')!.id;
});

afterAll(async () => {
  delete process.env.STORAGE_DRIVER;
  await ctx.cleanup();
});

describe('STORAGE_DRIVER=db — presign & PUT vào PostgreSQL', () => {
  it('presign trả URL /api/uploads/db/<id> ký HMAC; driver local từ chối nhận file', async () => {
    const p = await presignDb(ctx.users.ha, png);
    expect(p.uploadUrl.startsWith(`/api/uploads/db/${p.uploadId}?`)).toBe(true);
    expect(p.uploadUrl).toContain(`expires=${p.expires}`);
    expect(p.token).toMatch(/^[0-9a-f]{64}$/);
    expect(p.storageKey).toBe(`${p.uploadId}.png`);

    // Đang ở driver db → handler của driver local phải từ chối
    await expectAppError(() => handleLocalUpload(ctx.db, uploadParams(p, png)), 'NOT_FOUND', 404);

    // Chưa PUT thì chưa có blob và finalize báo chưa nhận được tệp
    expect(await statDbBlob(ctx.db, p.storageKey)).toBeNull();
    await expectAppError(() => finalizeUpload(ctx.db, p.uploadId, ctx.users.ha), 'UPLOAD_NOT_READY', 409);
  });

  it('kiểm tra token/hạn/content-type/kích thước/magic bytes trước khi ghi blob', async () => {
    const p = await presignDb(ctx.users.ha, png);

    await expectAppError(() => handleDbUpload(ctx.db, { ...uploadParams(p, png), token: 'a'.repeat(64) }), 'FORBIDDEN', 403);
    await expectAppError(() => handleDbUpload(ctx.db, { ...uploadParams(p, png), nowSeconds: p.expires + 10 }), 'UPLOAD_EXPIRED', 410);
    await expectAppError(() => handleDbUpload(ctx.db, { ...uploadParams(p, png), contentType: 'application/pdf' }), 'UNSUPPORTED_MEDIA_TYPE', 415);
    await expectAppError(() => handleDbUpload(ctx.db, uploadParams(p, png.slice(0, png.length - 1))), 'BAD_REQUEST', 400);

    // Nội dung không phải PNG thật (chỉ đổi Content-Type/size) → magic bytes chặn, không ghi blob
    const fake = new TextEncoder().encode('<html><script>alert(1)</script></html>');
    const pFake = await presignDb(ctx.users.ha, fake, 'image/png', 'fake.png');
    await expectAppError(() => handleDbUpload(ctx.db, uploadParams(pFake, fake)), 'UNSUPPORTED_MEDIA_TYPE', 415);
    expect(await statDbBlob(ctx.db, pFake.storageKey)).toBeNull();

    // Các request lỗi không làm mất hiệu lực phiên → PUT đúng vẫn thành công
    expect(await statDbBlob(ctx.db, p.storageKey)).toBeNull();
    expect(await handleDbUpload(ctx.db, uploadParams(p, png))).toEqual({ ok: true, uploadId: p.uploadId });
    expect(await statDbBlob(ctx.db, p.storageKey)).toEqual({ size: png.length });

    // Không cho tái sử dụng phiên đã ready
    await expectAppError(() => handleDbUpload(ctx.db, uploadParams(p, png)), 'UPLOAD_NOT_READY', 409);
  });

  it('blob lưu đủ bytes, đọc theo khoảng (Range) khớp từng đoạn; finalize idempotent, sai chủ → 404', async () => {
    const p = await presignDb(ctx.users.ha, png);
    await handleDbUpload(ctx.db, uploadParams(p, png));

    const full = await readDbBlob(ctx.db, p.storageKey, 0, png.length - 1);
    expect(full.length).toBe(png.length);
    expect(Buffer.compare(Buffer.from(full), Buffer.from(png))).toBe(0);

    const head = await readDbBlob(ctx.db, p.storageKey, 0, 3);
    expect(Buffer.from(head)).toEqual(Buffer.from(png.slice(0, 4)));
    const middle = await readDbBlob(ctx.db, p.storageKey, 100, 199);
    expect(Buffer.from(middle)).toEqual(Buffer.from(png.slice(100, 200)));
    const tail = await readDbBlob(ctx.db, p.storageKey, png.length - 5, png.length - 1);
    expect(Buffer.from(tail)).toEqual(Buffer.from(png.slice(png.length - 5)));

    // finalize: người khác không thấy phiên → 404; chủ phiên → ready; gọi lại idempotent
    await expectAppError(() => finalizeUpload(ctx.db, p.uploadId, ctx.users.an), 'NOT_FOUND', 404);
    const fin = await finalizeUpload(ctx.db, p.uploadId, ctx.users.ha);
    expect(fin.attachment).toMatchObject({ id: p.uploadId, mimeType: 'image/png', kind: 'image', sizeBytes: png.length });
    const again = await finalizeUpload(ctx.db, p.uploadId, ctx.users.ha);
    expect(again.attachment.id).toBe(p.uploadId);
    const [row] = await ctx.db.query<{ status: string }>('SELECT status FROM attachments WHERE id = $1', [p.uploadId]);
    expect(row?.status).toBe('ready');
  });

  it('tệp văn bản .txt cũng lưu/đọc đúng qua bytea; phiên hết hạn bị dọn bởi cleanup', async () => {
    const txt = new TextEncoder().encode('Ghi chú giới hạn hàm số\nDùng định lý kẹp.\n');
    const p = await presignDb(ctx.users.ha, txt, 'text/plain', 'ghi-chu.txt');
    expect(p.storageKey).toBe(`${p.uploadId}.txt`);
    await handleDbUpload(ctx.db, { ...uploadParams(p, txt), contentType: 'text/plain; charset=utf-8' });
    const read = await readDbBlob(ctx.db, p.storageKey, 0, txt.length - 1);
    expect(new TextDecoder().decode(read)).toBe('Ghi chú giới hạn hàm số\nDùng định lý kẹp.\n');

    // Phiên quá hạn (chưa PUT) → finalize 410, cleanup chuyển orphan
    const expired = await presignDb(ctx.users.ha, png);
    await ctx.db.query(`UPDATE attachments SET expires_at = now() - interval '1 minute' WHERE id = $1`, [expired.uploadId]);
    await expectAppError(() => finalizeUpload(ctx.db, expired.uploadId, ctx.users.ha), 'UPLOAD_EXPIRED', 410);
    const { cleanupExpiredUploads } = await import('@/lib/services/uploads');
    expect(await cleanupExpiredUploads(ctx.db)).toBeGreaterThanOrEqual(1);
    const [row] = await ctx.db.query<{ status: string }>('SELECT status FROM attachments WHERE id = $1', [expired.uploadId]);
    expect(row?.status).toBe('orphan');
  });
});

describe('STORAGE_DRIVER=db — gắn vào bài & kiểm soát quyền xem tệp', () => {
  it('upload → gắn vào bài pending của ha → quyền xem theo privacy; finalize thiếu blob → lỗi validation khi gắn', async () => {
    const p = await presignDb(ctx.users.ha, png);
    await handleDbUpload(ctx.db, uploadParams(p, png));
    const { attachment } = await finalizeUpload(ctx.db, p.uploadId, ctx.users.ha);
    expect(attachment.url).toBe(`/api/files/${p.uploadId}`);

    const { post } = await createPost(
      ctx.db,
      ctx.users.ha,
      postCreateSchema.parse({
        title: 'Bài tập giới hạn có ảnh minh họa lưu trong DB',
        bodyMd: 'Đề bài kèm hình vẽ (lưu trong PostgreSQL vì chạy serverless).',
        subjectId,
        type: 'problem',
        attachmentIds: [p.uploadId],
      }),
    );
    expect(post.status).toBe('pending');

    const own = await getPostDetail(ctx.db, post.id, ctx.users.ha);
    expect(own?.attachments).toHaveLength(1);
    expect(own?.attachments[0]).toMatchObject({ id: p.uploadId, fileName: 'anh-db.png', mimeType: 'image/png', url: `/api/files/${p.uploadId}` });

    // Bài pending: khách/an không xem được file; tác giả + mod xem được
    expect(await getFileForViewer(ctx.db, p.uploadId, null)).toBeNull();
    expect(await getFileForViewer(ctx.db, p.uploadId, ctx.users.an)).toBeNull();
    const authorFile = await getFileForViewer(ctx.db, p.uploadId, ctx.users.ha);
    expect(authorFile).toMatchObject({ id: p.uploadId, inline: true, mimeType: 'image/png', storageKey: p.storageKey });
    expect(await getFileForViewer(ctx.db, p.uploadId, ctx.users.mod)).not.toBeNull();

    // Sau khi được duyệt công khai → khách xem được
    await ctx.db.query(`UPDATE posts SET status = 'published', published_at = now() WHERE id = $1`, [post.id]);
    expect(await getFileForViewer(ctx.db, p.uploadId, null)).toMatchObject({ id: p.uploadId, kind: 'image' });

    // Tệp đã gắn không dùng lại được; upload mới chưa finalize (status pending) bị từ chối khi gắn
    await expectAppError(
      () =>
        createPost(
          ctx.db,
          ctx.users.ha,
          postCreateSchema.parse({
            title: 'Bài thứ hai dùng lại tệp đã gắn',
            bodyMd: 'Nội dung thử tái sử dụng tệp.',
            subjectId,
            type: 'problem',
            attachmentIds: [p.uploadId],
          }),
        ),
      'VALIDATION_ERROR',
      422,
    );

    const pending = await presignDb(ctx.users.ha, png);
    await expectAppError(
      () =>
        createPost(
          ctx.db,
          ctx.users.ha,
          postCreateSchema.parse({
            title: 'Bài thứ ba gắn tệp chưa finalize',
            bodyMd: 'Nội dung thử gắn tệp chưa upload xong.',
            subjectId,
            type: 'problem',
            attachmentIds: [pending.uploadId],
          }),
        ),
      'VALIDATION_ERROR',
      422,
    );
  });

  it('bài riêng tư: mod/admin cũng không xem được tệp lưu trong DB', async () => {
    const p = await presignDb(ctx.users.an, png);
    await handleDbUpload(ctx.db, uploadParams(p, png));
    await finalizeUpload(ctx.db, p.uploadId, ctx.users.an);
    const { post } = await createPost(
      ctx.db,
      ctx.users.an,
      postCreateSchema.parse({
        title: 'Ghi chú riêng tư có ảnh minh họa',
        bodyMd: 'Nội dung chỉ chủ bài xem được.',
        subjectId,
        type: 'theory',
        visibility: 'private',
        attachmentIds: [p.uploadId],
      }),
    );
    expect(post.status).toBe('published');
    expect(await getFileForViewer(ctx.db, p.uploadId, ctx.users.an)).not.toBeNull();
    expect(await getFileForViewer(ctx.db, p.uploadId, ctx.users.ha)).toBeNull();
    expect(await getFileForViewer(ctx.db, p.uploadId, ctx.users.mod)).toBeNull();
    expect(await getFileForViewer(ctx.db, p.uploadId, ctx.users.admin)).toBeNull();
    expect(await getFileForViewer(ctx.db, p.uploadId, null)).toBeNull();
  });
});
