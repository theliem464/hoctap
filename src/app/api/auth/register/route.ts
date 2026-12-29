import type { NextRequest } from 'next/server';
import { jsonOk, readJson, withOptionalAuth } from '@/lib/auth/api';
import { createSession, SESSION_COOKIE } from '@/lib/auth/session';
import { getDb } from '@/lib/db';
import { err } from '@/lib/errors';
import { checkRateLimit, clientIp } from '@/lib/rate-limit';
import { registerSchema } from '@/lib/validation';
import { registerUser } from '@/lib/services/users';

export const runtime = 'nodejs';

export const POST = withOptionalAuth(async (request: NextRequest) => {
  const limit = checkRateLimit(`register:${clientIp(request)}`, 10, 60 * 60 * 1000);
  if (!limit.ok) throw err.rateLimited('Bạn đã đăng ký quá nhiều tài khoản. Vui lòng thử lại sau.');

  const input = await readJson(request, registerSchema);
  const db = await getDb();
  const user = await registerUser(db, input);
  const session = await createSession(db, user.id);

  const response = jsonOk({ user }, 201);
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: session.expiresAt,
  });
  return response;
});
