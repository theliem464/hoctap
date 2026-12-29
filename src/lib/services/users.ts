import { randomUUID } from 'node:crypto';
import type { Db, DbClient } from '../db/types';
import type { Role, SessionUser } from '../types';
import { AppError, err, pgErrorCode } from '../errors';
import { hashPassword, verifyPassword } from '../auth/password';
import type { RegisterInput } from '../validation';
import { asRole, iso, num } from './shared';
import { ensureDefaultCollection } from './collections';

interface UserRow extends Record<string, unknown> {
  id: string;
  email: string;
  passwordHash?: string;
  displayName: string;
  role: Role;
  bio: string;
  reputation: number | string;
  createdAt: string | Date;
}

function mapUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: asRole(row.role),
    bio: row.bio ?? '',
    reputation: num(row.reputation),
    createdAt: iso(row.createdAt),
  };
}

export async function registerUser(db: Db, input: RegisterInput): Promise<SessionUser> {
  const existing = await db.query('SELECT 1 AS ok FROM users WHERE lower(email) = lower($1) LIMIT 1', [input.email]);
  if (existing[0]) throw err.conflict('EMAIL_TAKEN', 'Email này đã được sử dụng. Hãy đăng nhập hoặc dùng email khác.');

  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  const createdAt = new Date().toISOString();
  try {
    await db.tx(async (tx) => {
      await tx.query(
        `INSERT INTO users (id, email, password_hash, display_name, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $5)`,
        [id, input.email, passwordHash, input.displayName, createdAt],
      );
      await ensureDefaultCollection(tx, id);
    });
  } catch (error) {
    if (pgErrorCode(error) === '23505') {
      throw err.conflict('EMAIL_TAKEN', 'Email này đã được sử dụng. Hãy đăng nhập hoặc dùng email khác.');
    }
    throw error;
  }
  return {
    id,
    email: input.email,
    displayName: input.displayName,
    role: 'user',
    bio: '',
    reputation: 0,
    createdAt,
  };
}

const INVALID_CREDENTIALS_MESSAGE = 'Email hoặc mật khẩu không đúng.';

export async function loginUser(db: DbClient, email: string, password: string): Promise<SessionUser> {
  const rows = await db.query<UserRow>(
    `SELECT id, email, password_hash AS "passwordHash", display_name AS "displayName", role, bio,
            reputation, created_at AS "createdAt"
       FROM users WHERE lower(email) = lower($1) LIMIT 1`,
    [email.trim()],
  );
  const row = rows[0];
  if (!row || !row.passwordHash) throw new AppError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE, 401);
  const ok = await verifyPassword(password, row.passwordHash);
  if (!ok) throw new AppError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE, 401);
  return mapUser(row);
}

export async function findUserById(db: DbClient, userId: string): Promise<SessionUser | null> {
  const rows = await db.query<UserRow>(
    `SELECT id, email, display_name AS "displayName", role, bio, reputation, created_at AS "createdAt"
       FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0] ? mapUser(rows[0]) : null;
}
