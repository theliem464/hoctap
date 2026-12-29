import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { getDb, resetGlobalDb } from '@/lib/db';
import { POST as loginPOST } from '@/app/api/auth/login/route';
import { GET as meGET } from '@/app/api/auth/me/route';
import { GET as listPostsGET, POST as createPostPOST } from '@/app/api/posts/route';
import { GET as getPostGET } from '@/app/api/posts/[id]/route';
import { POST as createSolutionPOST } from '@/app/api/posts/[id]/solutions/route';
import { POST as voteSolutionPOST } from '@/app/api/solutions/[id]/vote/route';
import { GET as moderationGET } from '@/app/api/moderation/route';
import { PATCH as adminUserPATCH } from '@/app/api/admin/users/[id]/route';
import { POST as reportPOST } from '@/app/api/reports/route';
import { POST as presignPOST } from '@/app/api/uploads/presign/route';
import { PUT as localPutPUT } from '@/app/api/uploads/local/[id]/route';
import { POST as finalizePOST } from '@/app/api/uploads/[id]/finalize/route';
import { GET as fileGET } from '@/app/api/files/[id]/route';

/**
 * Test tầng HTTP (route handlers thật + wrapper withAuth/withRole/withOptionalAuth + assertSameOrigin +
 * assertRouteParams). Dùng singleton getDb() trỏ tới PGlite tạm (PGLITE_DATA_DIR) được tự seed.
 */
const ORIGIN = 'http://localhost:3000';

let dataDir: string;
let storageDir: string;
let prevDataDir: string | undefined;
let prevStorageDir: string | undefined;
let tokens: { an: string; linh: string; duc: string; mod: string; admin: string };
let ids: { p1: string; p2: string; p12: string; p13: string; s2: string; s13: string; ha: string; gt: string; anMidterm: string; pdf: string };

function ctx(params: { id: string }): { params: Promise<{ id: string }> };
function ctx(): { params: Promise<Record<string, string>> };
function ctx(params: Record<string, string> = {}): { params: Promise<Record<string, string>> } {
  return { params: Promise.resolve(params) };
}

function req(
  pathname: string,
  opts: { method?: string; token?: string; body?: unknown; origin?: string; headers?: Record<string, string> } = {},
): NextRequest {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.cookie = `vohoc_session=${opts.token}`;
  if (opts.origin) headers.origin = opts.origin;
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  return new NextRequest(`${ORIGIN}${pathname}`, { method: opts.method ?? 'GET', headers, body });
}

async function tokenFor(email: string, password: string): Promise<string> {
  const res = await loginPOST(req('/api/auth/login', { method: 'POST', body: { email, password } }));
  expect(res.status).toBe(200);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const match = /vohoc_session=([^;]+)/.exec(setCookie);
  if (!match) throw new Error('Không lấy được cookie phiên từ Set-Cookie.');
  return match[1]!;
}

async function bodyOf<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

beforeAll(async () => {
  prevDataDir = process.env.PGLITE_DATA_DIR;
  prevStorageDir = process.env.STORAGE_LOCAL_DIR;
  delete process.env.DATABASE_URL;
  delete process.env.STORAGE_DRIVER;
  delete process.env.SEED_ON_EMPTY;
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vohoc-api-db-'));
  storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vohoc-api-files-'));
  process.env.PGLITE_DATA_DIR = dataDir;
  process.env.STORAGE_LOCAL_DIR = storageDir;
  await resetGlobalDb();

  const db = await getDb();
  const one = async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> => {
    const [row] = await db.query<T>(sql, params);
    if (!row) throw new Error(`Không tìm thấy dữ liệu: ${sql}`);
    return row;
  };
  const p1 = await one<{ id: string }>('SELECT id FROM posts WHERE title = $1', ['Đề thi giữa kỳ Giải tích 1 – HK1 2025–2026']);
  const p2 = await one<{ id: string }>('SELECT id FROM posts WHERE title = $1', ['Giới hạn hàm số: 12 dạng bài và cách chọn hướng giải']);
  const p12 = await one<{ id: string }>('SELECT id FROM posts WHERE title = $1', ['Đề cương ôn tập Giải tích 1 – bản cập nhật 2026']);
  const p13 = await one<{ id: string }>('SELECT id FROM posts WHERE title = $1', ['Tổng hợp file công thức Giải tích 1 cực ngắn cho kỳ thi giữa kỳ']);
  const s2 = await one<{ id: string }>('SELECT id FROM solutions WHERE title = $1', ['Bài làm của mình (câu 1, 3, 4)']);
  const s13 = await one<{ id: string }>('SELECT id FROM solutions WHERE title = $1', ['Tối ưu bộ nhớ 1 chiều']);
  const ha = await one<{ id: string }>('SELECT id FROM users WHERE email = $1', ['ha@vohoc.vn']);
  const gt = await one<{ id: string }>('SELECT id FROM subjects WHERE slug = $1', ['giai-tich-1']);
  const an = await one<{ id: string }>('SELECT id FROM users WHERE email = $1', ['an@vohoc.vn']);
  const anMidterm = await one<{ id: string }>('SELECT id FROM collections WHERE user_id = $1 AND name = $2', [an.id, 'Giữa kỳ Giải tích 1']);
  const pdf = await one<{ id: string }>(`SELECT id FROM attachments WHERE post_id = $1 AND status = 'attached'`, [p1.id]);
  ids = { p1: p1.id, p2: p2.id, p12: p12.id, p13: p13.id, s2: s2.id, s13: s13.id, ha: ha.id, gt: gt.id, anMidterm: anMidterm.id, pdf: pdf.id };

  tokens = {
    an: await tokenFor('an@vohoc.vn', 'User@12345'),
    linh: await tokenFor('linh@vohoc.vn', 'User@12345'),
    duc: await tokenFor('duc@vohoc.vn', 'User@12345'),
    mod: await tokenFor('mod@vohoc.vn', 'Mod@12345'),
    admin: await tokenFor('admin@vohoc.vn', 'Admin@12345'),
  };
}, 60_000);

afterAll(async () => {
  await resetGlobalDb();
  if (prevDataDir === undefined) delete process.env.PGLITE_DATA_DIR;
  else process.env.PGLITE_DATA_DIR = prevDataDir;
  if (prevStorageDir === undefined) delete process.env.STORAGE_LOCAL_DIR;
  else process.env.STORAGE_LOCAL_DIR = prevStorageDir;
  await fs.rm(dataDir, { recursive: true, force: true }).catch(() => undefined);
  await fs.rm(storageDir, { recursive: true, force: true }).catch(() => undefined);
});

describe('GET /api/posts — tầm nhìn, scope, collectionId, ID sai định dạng', () => {
  it('guest thấy 9 bài; scope=mine yêu cầu đăng nhập; an thấy 3 bài của mình; collectionId của người khác → 404', async () => {
    const guest = await listPostsGET(req('/api/posts?pageSize=24'), ctx());
    expect(guest.status).toBe(200);
    const guestBody = await bodyOf<{ items: Array<{ id: string }>; total: number; pageSize: number }>(guest);
    expect(guestBody.total).toBe(9);
    expect(guestBody.items).toHaveLength(9);

    const mineGuest = await listPostsGET(req('/api/posts?scope=mine'), ctx());
    expect(mineGuest.status).toBe(401);
    expect((await bodyOf<{ error: { code: string } }>(mineGuest)).error.code).toBe('UNAUTHENTICATED');

    const mineAn = await listPostsGET(req('/api/posts?scope=mine&pageSize=24', { token: tokens.an }), ctx());
    expect(mineAn.status).toBe(200);
    expect((await bodyOf<{ total: number }>(mineAn)).total).toBe(3);

    const colAn = await listPostsGET(req(`/api/posts?collectionId=${ids.anMidterm}&pageSize=24`, { token: tokens.an }), ctx());
    expect(colAn.status).toBe(200);
    expect((await bodyOf<{ total: number }>(colAn)).total).toBe(4);
    const colLinh = await listPostsGET(req(`/api/posts?collectionId=${ids.anMidterm}`, { token: tokens.linh }), ctx());
    expect(colLinh.status).toBe(404);

    // moderation không phải tham số hợp lệ của API công khai → bị bỏ qua, vẫn chỉ trả bài published
    const sneaky = await listPostsGET(req('/api/posts?moderation=pending&pageSize=24'), ctx());
    const sneakyBody = await bodyOf<{ total: number; items: Array<{ status: string }> }>(sneaky);
    expect(sneakyBody.total).toBe(9);
    expect(sneakyBody.items.every((p) => p.status === 'published')).toBe(true);
  });

  it('GET /api/posts/[id]: ID sai định dạng → 404 (không 500); bài pending ẩn với guest, lộ với tác giả', async () => {
    const bad = await getPostGET(req('/api/posts/khong-phai-uuid'), ctx({ id: 'khong-phai-uuid' }));
    expect(bad.status).toBe(404);
    expect((await bodyOf<{ error: { code: string } }>(bad)).error.code).toBe('NOT_FOUND');

    const random = await getPostGET(req('/api/posts/00000000-0000-4000-8000-000000000000'), ctx({ id: '00000000-0000-4000-8000-000000000000' }));
    expect(random.status).toBe(404);

    const pendingGuest = await getPostGET(req(`/api/posts/${ids.p12}`), ctx({ id: ids.p12 }));
    expect(pendingGuest.status).toBe(404);
    const pendingDuc = await getPostGET(req(`/api/posts/${ids.p12}`, { token: tokens.duc }), ctx({ id: ids.p12 }));
    expect(pendingDuc.status).toBe(200);
    expect((await bodyOf<{ post: { status: string } }>(pendingDuc)).post.status).toBe('pending');
  });
});

describe('Auth & phân quyền ở tầng HTTP', () => {
  it('POST /api/auth/login sai mật khẩu → 401; đúng → set cookie HttpOnly + GET /api/auth/me', async () => {
    const wrong = await loginPOST(req('/api/auth/login', { method: 'POST', body: { email: 'an@vohoc.vn', password: 'SaiMatKhau@1' } }));
    expect(wrong.status).toBe(401);
    expect((await bodyOf<{ error: { code: string } }>(wrong)).error.code).toBe('INVALID_CREDENTIALS');

    const res = await loginPOST(req('/api/auth/login', { method: 'POST', body: { email: '  an@vohoc.vn ', password: 'User@12345' } }));
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('vohoc_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=lax');

    const me = await meGET(req('/api/auth/me', { token: tokens.an }), ctx());
    expect(me.status).toBe(200);
    const meBody = await bodyOf<{ user: { email: string; role: string } | null }>(me);
    expect(meBody.user).toMatchObject({ email: 'an@vohoc.vn', role: 'user' });
    const guestMe = await meGET(req('/api/auth/me'), ctx());
    expect((await bodyOf<{ user: unknown }>(guestMe)).user).toBeNull();
  });

  it('POST /api/posts: thiếu phiên → 401; Origin khác → 403; body sai → 422; hợp lệ (an) → 201 published', async () => {
    const payload = {
      title: 'Đề kiểm tra API route handler E2E',
      bodyMd: 'Nội dung bài đăng kiểm tra qua HTTP route handler.',
      subjectId: ids.gt,
      type: 'problem',
      tagNames: ['api'],
      attachmentIds: [],
    };

    const noAuth = await createPostPOST(req('/api/posts', { method: 'POST', body: payload }), ctx());
    expect(noAuth.status).toBe(401);
    expect((await bodyOf<{ error: { code: string } }>(noAuth)).error.code).toBe('UNAUTHENTICATED');

    const badOrigin = await createPostPOST(
      req('/api/posts', { method: 'POST', token: tokens.an, body: payload, origin: 'https://evil.example' }),
      ctx(),
    );
    expect(badOrigin.status).toBe(403);
    expect((await bodyOf<{ error: { code: string } }>(badOrigin)).error.code).toBe('FORBIDDEN');

    const invalid = await createPostPOST(
      req('/api/posts', { method: 'POST', token: tokens.an, body: { ...payload, title: 'ngắn' }, origin: ORIGIN }),
      ctx(),
    );
    expect(invalid.status).toBe(422);
    const invalidBody = await bodyOf<{ error: { code: string; details: Array<{ path: string }> } }>(invalid);
    expect(invalidBody.error.code).toBe('VALIDATION_ERROR');
    expect(invalidBody.error.details).toEqual(expect.arrayContaining([expect.objectContaining({ path: 'title' })]));

    // Body không phải JSON → 400
    const badJson = await createPostPOST(
      new NextRequest(`${ORIGIN}/api/posts`, {
        method: 'POST',
        headers: { cookie: `vohoc_session=${tokens.an}`, 'content-type': 'application/json' },
        body: '{không phải json',
      }),
      ctx(),
    );
    expect(badJson.status).toBe(400);
    expect((await bodyOf<{ error: { code: string } }>(badJson)).error.code).toBe('BAD_REQUEST');

    const ok = await createPostPOST(
      req('/api/posts', { method: 'POST', token: tokens.an, body: payload, origin: ORIGIN }),
      ctx(),
    );
    expect(ok.status).toBe(201);
    const okBody = await bodyOf<{ post: { id: string; status: string; visibility: string; pending: boolean } }>(ok);
    expect(okBody.post).toMatchObject({ status: 'published', visibility: 'public', pending: false });

    // duc (chưa đủ tin cậy) đăng bài công khai → pending
    const ducRes = await createPostPOST(
      req('/api/posts', { method: 'POST', token: tokens.duc, body: { ...payload, title: 'Bài công khai của Đức qua API' } }),
      ctx(),
    );
    expect(ducRes.status).toBe(201);
    expect((await bodyOf<{ post: { status: string; pending: boolean } }>(ducRes)).post).toMatchObject({ status: 'pending', pending: true });
  });

  it('GET /api/moderation: guest 401, user 403, mod 200; PATCH /api/admin/users/[id]: mod 403, admin 422/200', async () => {
    const guest = await moderationGET(req('/api/moderation'), ctx());
    expect(guest.status).toBe(401);
    const user = await moderationGET(req('/api/moderation', { token: tokens.an }), ctx());
    expect(user.status).toBe(403);
    expect((await bodyOf<{ error: { code: string } }>(user)).error.code).toBe('FORBIDDEN');
    const mod = await moderationGET(req('/api/moderation', { token: tokens.mod }), ctx());
    expect(mod.status).toBe(200);
    const modBody = await bodyOf<{ counts: { pendingPosts: number; openReports: number; logs: number } }>(mod);
    // 2 bài pending trong seed + 1 bài công khai của duc vừa tạo ở test trước
    expect(modBody.counts).toEqual({ pendingPosts: 3, openReports: 2, logs: 3 });

    const modPatch = await adminUserPATCH(
      req(`/api/admin/users/${ids.ha}`, { method: 'PATCH', token: tokens.mod, body: { role: 'moderator' } }),
      ctx({ id: ids.ha }),
    );
    expect(modPatch.status).toBe(403);

    const invalid = await adminUserPATCH(
      req(`/api/admin/users/${ids.ha}`, { method: 'PATCH', token: tokens.admin, body: { role: 'superadmin' } }),
      ctx({ id: ids.ha }),
    );
    expect(invalid.status).toBe(422);

    const ok = await adminUserPATCH(
      req(`/api/admin/users/${ids.ha}`, { method: 'PATCH', token: tokens.admin, body: { role: 'moderator' } }),
      ctx({ id: ids.ha }),
    );
    expect(ok.status).toBe(200);
    expect((await bodyOf<{ user: { id: string; role: string } }>(ok)).user).toMatchObject({ id: ids.ha, role: 'moderator' });

    const self = await adminUserPATCH(
      req(`/api/admin/users/${ids.ha}`, { method: 'PATCH', token: tokens.admin, body: { role: 'user' } }),
      ctx({ id: ids.ha }),
    );
    expect(self.status).toBe(200);

    // admin tự hạ quyền chính mình → 409 CANNOT_DEMOTE_SELF
    const adminMe = await meGET(req('/api/auth/me', { token: tokens.admin }), ctx());
    const adminId = (await bodyOf<{ user: { id: string } }>(adminMe)).user.id;
    const demoteSelf = await adminUserPATCH(
      req(`/api/admin/users/${adminId}`, { method: 'PATCH', token: tokens.admin, body: { role: 'user' } }),
      ctx({ id: adminId }),
    );
    expect(demoteSelf.status).toBe(409);
    expect((await bodyOf<{ error: { code: string } }>(demoteSelf)).error.code).toBe('CANNOT_DEMOTE_SELF');
  });

  it('POST /api/posts/[id]/solutions + vote: tự vote 403 SELF_VOTE_NOT_ALLOWED; người khác vote 200', async () => {
    const create = await createSolutionPOST(
      req(`/api/posts/${ids.p1}/solutions`, {
        method: 'POST',
        token: tokens.duc,
        body: { title: 'Lời giải nộp qua API', bodyMd: 'Trình bày lời giải ngắn gọn qua HTTP route handler.' },
      }),
      ctx({ id: ids.p1 }),
    );
    expect(create.status).toBe(201);
    const solutionId = (await bodyOf<{ solution: { id: string } }>(create)).solution.id;

    const selfVote = await voteSolutionPOST(req(`/api/solutions/${solutionId}/vote`, { method: 'POST', token: tokens.duc }), ctx({ id: solutionId }));
    expect(selfVote.status).toBe(403);
    expect((await bodyOf<{ error: { code: string } }>(selfVote)).error.code).toBe('SELF_VOTE_NOT_ALLOWED');

    const vote = await voteSolutionPOST(req(`/api/solutions/${solutionId}/vote`, { method: 'POST', token: tokens.an }), ctx({ id: solutionId }));
    expect(vote.status).toBe(200);
    expect(await bodyOf(vote)).toEqual({ voted: true, voteCount: 1 });

    const badId = await voteSolutionPOST(req('/api/solutions/khong-hop-le/vote', { method: 'POST', token: tokens.an }), ctx({ id: 'khong-hop-le' }));
    expect(badId.status).toBe(404);

    const pendingPost = await createSolutionPOST(
      req(`/api/posts/${ids.p12}/solutions`, { method: 'POST', token: tokens.duc, body: { bodyMd: 'Nộp sớm khi bài còn chờ duyệt.' } }),
      ctx({ id: ids.p12 }),
    );
    expect(pendingPost.status).toBe(403);
  });

  it('POST /api/reports: tạo 201, trùng 409 ALREADY_REPORTED, target lạ 404', async () => {
    const payload = { targetType: 'post', targetId: ids.p2, reason: 'spam', details: 'Báo cáo qua API route.' };
    const first = await reportPOST(req('/api/reports', { method: 'POST', token: tokens.an, body: payload }), ctx());
    expect(first.status).toBe(201);
    expect((await bodyOf<{ reportId: string }>(first)).reportId).toMatch(/^[0-9a-f-]{36}$/);

    const dup = await reportPOST(req('/api/reports', { method: 'POST', token: tokens.an, body: payload }), ctx());
    expect(dup.status).toBe(409);
    expect((await bodyOf<{ error: { code: string } }>(dup)).error.code).toBe('ALREADY_REPORTED');

    const unknown = await reportPOST(
      req('/api/reports', { method: 'POST', token: tokens.an, body: { ...payload, targetId: '00000000-0000-4000-8000-000000000000' } }),
      ctx(),
    );
    expect(unknown.status).toBe(404);
  });
});

describe('Upload qua API: presign → PUT local → finalize → gắn bài pending → xem file theo quyền', () => {
  it('kiểm tra allowlist/size ở presign; luồng upload thật; file pending chỉ tác giả + mod xem được; Range 206', async () => {
    const html = await presignPOST(req('/api/uploads/presign', { method: 'POST', token: tokens.duc, body: { fileName: 'x.html', mimeType: 'text/html', sizeBytes: 100 } }), ctx());
    expect(html.status).toBe(415);
    expect((await bodyOf<{ error: { code: string } }>(html)).error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const huge = await presignPOST(
      req('/api/uploads/presign', { method: 'POST', token: tokens.duc, body: { fileName: 'de.pdf', mimeType: 'application/pdf', sizeBytes: 26 * 1024 * 1024 } }),
      ctx(),
    );
    expect(huge.status).toBe(413);
    expect((await bodyOf<{ error: { code: string } }>(huge)).error.code).toBe('FILE_TOO_LARGE');

    const png = await fs.readFile(path.join(process.cwd(), 'seed-assets', 'loi-giai-cau-3.png'));
    const presign = await presignPOST(
      req('/api/uploads/presign', { method: 'POST', token: tokens.duc, body: { fileName: 'minh-hoa.png', mimeType: 'image/png', sizeBytes: png.length } }),
      ctx(),
    );
    expect(presign.status).toBe(201);
    const p = await bodyOf<{ uploadId: string; uploadUrl: string; method: string; headers: Record<string, string> }>(presign);
    expect(p.method).toBe('PUT');
    expect(p.headers['Content-Type']).toBe('image/png');
    const uploadUrl = new URL(p.uploadUrl, ORIGIN);
    expect(uploadUrl.pathname).toBe(`/api/uploads/local/${p.uploadId}`);

    // PUT file thật qua route handler local
    const put = await localPutPUT(
      new NextRequest(uploadUrl, { method: 'PUT', headers: { 'content-type': 'image/png' }, body: new Uint8Array(png) }),
      ctx({ id: p.uploadId }),
    );
    expect(put.status).toBe(200);
    expect(await bodyOf(put)).toEqual({ ok: true, uploadId: p.uploadId });

    const fin = await finalizePOST(req(`/api/uploads/${p.uploadId}/finalize`, { method: 'POST', token: tokens.duc }), ctx({ id: p.uploadId }));
    expect(fin.status).toBe(200);
    expect((await bodyOf<{ attachment: { id: string; mimeType: string; kind: string } }>(fin)).attachment).toMatchObject({
      id: p.uploadId,
      mimeType: 'image/png',
      kind: 'image',
    });

    // Gắn vào bài công khai của duc → bài pending (chưa đủ tin cậy)
    const post = await createPostPOST(
      req('/api/posts', {
        method: 'POST',
        token: tokens.duc,
        body: {
          title: 'Bài pending có tệp minh họa qua API',
          bodyMd: 'Nội dung bài đăng kèm ảnh minh họa vừa upload.',
          subjectId: ids.gt,
          type: 'problem',
          attachmentIds: [p.uploadId],
        },
      }),
      ctx(),
    );
    expect(post.status).toBe(201);
    const postBody = await bodyOf<{ post: { id: string; status: string; pending: boolean } }>(post);
    expect(postBody.post).toMatchObject({ status: 'pending', pending: true });

    // Quyền xem file: guest/an 404, tác giả + mod 200
    const guestFile = await fileGET(req(`/api/files/${p.uploadId}`), ctx({ id: p.uploadId }));
    expect(guestFile.status).toBe(404);
    const anFile = await fileGET(req(`/api/files/${p.uploadId}`, { token: tokens.an }), ctx({ id: p.uploadId }));
    expect(anFile.status).toBe(404);
    const ownerFile = await fileGET(req(`/api/files/${p.uploadId}`, { token: tokens.duc }), ctx({ id: p.uploadId }));
    expect(ownerFile.status).toBe(200);
    expect(ownerFile.headers.get('content-type')).toBe('image/png');
    expect(ownerFile.headers.get('content-disposition')).toContain('inline');
    expect((await ownerFile.arrayBuffer()).byteLength).toBe(png.length);
    const modFile = await fileGET(req(`/api/files/${p.uploadId}`, { token: tokens.mod }), ctx({ id: p.uploadId }));
    expect(modFile.status).toBe(200);

    // Range request cho ảnh → 206
    const partial = await fileGET(req(`/api/files/${p.uploadId}`, { token: tokens.duc, headers: { range: 'bytes=0-3' } }), ctx({ id: p.uploadId }));
    expect(partial.status).toBe(206);
    expect(partial.headers.get('content-range')).toBe(`bytes 0-3/${png.length}`);
    expect((await partial.arrayBuffer()).byteLength).toBe(4);

    // File PDF công khai của seed: guest xem được với Content-Type PDF, ID sai → 404
    const pdfRes = await fileGET(req(`/api/files/${ids.pdf}`), ctx({ id: ids.pdf }));
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toBe('application/pdf');
    const badFile = await fileGET(req('/api/files/khong-hop-le'), ctx({ id: 'khong-hop-le' }));
    expect(badFile.status).toBe(404);
  });
});
