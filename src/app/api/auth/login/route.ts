import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withOptionalAuth } from '@/lib/auth/api';
import { createSession, SESSION_COOKIE } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { checkRateLimit, clientIp } from '@/lib/rate-limit';
import { loginSchema } from '@/lib/validation';
import { loginUser } from '@/lib/services/users';

export const runtime = 'nodejs';

export const POST = withOptionalAuth(async (request: NextRequest) => {
  const limit = checkRateLimit(`login:${clientIp(request)}`, 20, 5 * 60 * 1000);
  if (!limit.ok) {
    throw err.rateLimited(`Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ${limit.retryAfterSeconds} giây.`);
  }

  const input = await readJson(request, loginSchema);
  const db = await getDb();
  const user = await loginUser(db, input.email, input.password);
  const session = await createSession(db, user.id);

  const response = jsonOk({ user });
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: session.expiresAt,
  });
  return response;
});
