import 'server-only';
import { cache } from 'react';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '../db';
import type { DbClient } from '../db/types';
import type { Role, SessionUser } from '../types';
import { isAdmin, isModerator } from './rbac';

export const SESSION_COOKIE = 'vohoc_session';
export const SESSION_TTL_DAYS = 30;
const SESSION_TTL_SECONDS = SESSION_TTL_DAYS * 24 * 60 * 60;

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface CreatedSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
}

/** Tạo session trong DB. Chỉ trả token gốc một lần cho cookie; DB chỉ lưu hash. */
export async function createSession(db: DbClient, userId: string): Promise<CreatedSession> {
  const token = randomBytes(32).toString('hex');
  const sessionId = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await db.query('INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)', [
    sessionId,
    userId,
    expiresAt.toISOString(),
  ]);
  return { token, sessionId, expiresAt };
}

export async function deleteSession(db: DbClient, token: string): Promise<void> {
  await db.query('DELETE FROM sessions WHERE id = $1', [hashSessionToken(token)]);
}

interface SessionUserRow extends Record<string, unknown> {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  bio: string;
  reputation: number;
  createdAt: string | Date;
}

export function mapSessionUser(row: SessionUserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    bio: row.bio ?? '',
    reputation: Number(row.reputation ?? 0),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function getUserBySessionToken(db: DbClient, token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const rows = await db.query<SessionUserRow>(
    `SELECT u.id, u.email, u.display_name AS "displayName", u.role, u.bio, u.reputation,
            u.created_at AS "createdAt"
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.expires_at > now()`,
    [hashSessionToken(token)],
  );
  return rows[0] ? mapSessionUser(rows[0]) : null;
}

/** Người dùng hiện tại cho Server Components (cache theo request). */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  return getUserBySessionToken(db, token);
});

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

/** Dùng trong Server Components: yêu cầu đăng nhập, chưa có thì chuyển tới /login. */
export async function requireUser(nextPath?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    const target = nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : '/login';
    redirect(target);
  }
  return user;
}

export async function requireRole(roles: Role[], nextPath?: string): Promise<SessionUser> {
  const user = await requireUser(nextPath);
  const allowed = roles.some((role) => (role === 'admin' ? isAdmin(user) : role === 'moderator' ? isModerator(user) : true));
  if (!allowed) redirect('/');
  return user;
}
