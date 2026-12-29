import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectAppError, setupTestDb, type TestContext } from '../helpers';
import { findUserById, loginUser, registerUser } from '@/lib/services/users';
import { listCollections } from '@/lib/services/collections';
import {
  SESSION_COOKIE,
  createSession,
  deleteSession,
  getUserBySessionToken,
  hashSessionToken,
} from '@/lib/auth/session';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await setupTestDb();
});

afterAll(async () => {
  await ctx.cleanup();
});

describe('đăng ký / đăng nhập', () => {
  it('đăng ký tài khoản mới: vai trò user, có bộ sưu tập mặc định, mật khẩu băm scrypt', async () => {
    const user = await registerUser(ctx.db, {
      email: 'newbie@vohoc.vn',
      password: 'Newbie@12345',
      displayName: 'Bạn Mới',
    });
    expect(user.role).toBe('user');
    expect(user.email).toBe('newbie@vohoc.vn');
    expect(user.reputation).toBe(0);

    const [row] = await ctx.db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    expect(row?.password_hash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(row?.password_hash).not.toContain('Newbie@12345');

    const collections = await listCollections(ctx.db, user.id);
    expect(collections).toHaveLength(1);
    expect(collections[0]).toMatchObject({ isDefault: true, name: 'Ôn tập của tôi', postCount: 0 });
  });

  it('chặn đăng ký trùng email (không phân biệt hoa thường)', async () => {
    await expectAppError(
      () => registerUser(ctx.db, { email: 'AN@vohoc.vn', password: 'User@12345', displayName: 'An Giả' }),
      'EMAIL_TAKEN',
      409,
    );
    await expectAppError(
      () => registerUser(ctx.db, { email: 'newbie@vohoc.vn', password: 'Newbie@12345', displayName: 'Bạn Mới 2' }),
      'EMAIL_TAKEN',
      409,
    );
  });

  it('đăng nhập đúng/sai mật khẩu và không phân biệt hoa thường email', async () => {
    const user = await loginUser(ctx.db, '  NEWBIE@vohoc.vn ', 'Newbie@12345');
    expect(user.email).toBe('newbie@vohoc.vn');
    expect(user.displayName).toBe('Bạn Mới');
    await expectAppError(() => loginUser(ctx.db, 'newbie@vohoc.vn', 'WrongPass123'), 'INVALID_CREDENTIALS', 401);
    await expectAppError(() => loginUser(ctx.db, 'khong-ton-tai@vohoc.vn', 'User@12345'), 'INVALID_CREDENTIALS', 401);
  });

  it('tài khoản seed có đúng vai trò và tìm được theo id', async () => {
    expect(ctx.users.an.role).toBe('user');
    expect(ctx.users.mod.role).toBe('moderator');
    expect(ctx.users.admin.role).toBe('admin');
    const found = await findUserById(ctx.db, ctx.users.mod.id);
    expect(found?.email).toBe('mod@vohoc.vn');
    expect(found?.role).toBe('moderator');
    expect(await findUserById(ctx.db, '00000000-0000-4000-8000-000000000000')).toBeNull();
  });
});

describe('phiên đăng nhập (session cookie token, DB chỉ lưu hash)', () => {
  it('tạo phiên: DB lưu SHA-256 của token, không lưu token gốc', async () => {
    const session = await createSession(ctx.db, ctx.users.an.id);
    expect(session.token).toMatch(/^[0-9a-f]{64}$/);
    expect(session.sessionId).toBe(hashSessionToken(session.token));
    expect(session.sessionId).not.toBe(session.token);
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000);

    const [row] = await ctx.db.query<{ id: string; userId: string }>(
      'SELECT id, user_id AS "userId" FROM sessions WHERE id = $1',
      [session.sessionId],
    );
    expect(row).toEqual({ id: session.sessionId, userId: ctx.users.an.id });
    const rawRows = await ctx.db.query('SELECT 1 AS ok FROM sessions WHERE id = $1', [session.token]);
    expect(rawRows).toHaveLength(0);
  });

  it('tra cứu người dùng từ token; token sai/rỗng trả null', async () => {
    const session = await createSession(ctx.db, ctx.users.duc.id);
    const user = await getUserBySessionToken(ctx.db, session.token);
    expect(user?.id).toBe(ctx.users.duc.id);
    expect(user?.email).toBe('duc@vohoc.vn');
    expect(await getUserBySessionToken(ctx.db, 'sai-token')).toBeNull();
    expect(await getUserBySessionToken(ctx.db, undefined)).toBeNull();
    expect(await getUserBySessionToken(ctx.db, '')).toBeNull();
    expect(SESSION_COOKIE).toBe('vohoc_session');
  });

  it('phiên hết hạn bị từ chối; đăng xuất xóa phiên', async () => {
    const expired = await createSession(ctx.db, ctx.users.ha.id);
    await ctx.db.query(`UPDATE sessions SET expires_at = now() - interval '1 minute' WHERE id = $1`, [expired.sessionId]);
    expect(await getUserBySessionToken(ctx.db, expired.token)).toBeNull();

    const active = await createSession(ctx.db, ctx.users.ha.id);
    expect(await getUserBySessionToken(ctx.db, active.token)).not.toBeNull();
    await deleteSession(ctx.db, active.token);
    expect(await getUserBySessionToken(ctx.db, active.token)).toBeNull();
  });
});
