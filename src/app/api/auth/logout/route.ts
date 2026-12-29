import type { NextRequest } from 'next/server';
import { jsonOk, withOptionalAuth } from '@/lib/auth/api';
import { deleteSession, SESSION_COOKIE } from '@/lib/auth/session';
import { getDb } from '@/lib/db';

export const runtime = 'nodejs';

export const POST = withOptionalAuth(async (request: NextRequest) => {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await deleteSession(db, token);
  }
  const response = jsonOk({ ok: true });
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
});
