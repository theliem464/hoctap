import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createDb, type Db } from '@/lib/db';
import { isAppError, type AppError } from '@/lib/errors';
import { loginUser } from '@/lib/services/users';
import type { SessionUser } from '@/lib/types';

export interface SeedUsers {
  an: SessionUser;
  linh: SessionUser;
  duc: SessionUser;
  ha: SessionUser;
  mod: SessionUser;
  admin: SessionUser;
}

export interface TestContext {
  db: Db;
  storageDir: string;
  users: SeedUsers;
  cleanup: () => Promise<void>;
}

/**
 * Tạo DB PGlite trong RAM + seed dữ liệu demo + thư mục storage tạm.
 * Mỗi file test gọi một lần trong beforeAll để cô lập dữ liệu.
 */
export async function setupTestDb(): Promise<TestContext> {
  const storageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'vohoc-test-'));
  process.env.STORAGE_LOCAL_DIR = storageDir;
  delete process.env.STORAGE_DRIVER;
  const db = await createDb({ memory: true, seed: true, storageDir });

  const an = await loginUser(db, 'an@vohoc.vn', 'User@12345');
  const linh = await loginUser(db, 'linh@vohoc.vn', 'User@12345');
  const duc = await loginUser(db, 'duc@vohoc.vn', 'User@12345');
  const ha = await loginUser(db, 'ha@vohoc.vn', 'User@12345');
  const mod = await loginUser(db, 'mod@vohoc.vn', 'Mod@12345');
  const admin = await loginUser(db, 'admin@vohoc.vn', 'Admin@12345');

  return {
    db,
    storageDir,
    users: { an, linh, duc, ha, mod, admin },
    cleanup: async () => {
      await db.close().catch(() => undefined);
      await fs.rm(storageDir, { recursive: true, force: true });
    },
  };
}

/** Khẳng định một promise ném AppError với code/status mong đợi; trả về lỗi để kiểm tra thêm. */
export async function expectAppError(
  action: () => Promise<unknown>,
  code: string,
  status?: number,
): Promise<AppError> {
  try {
    await action();
  } catch (error) {
    if (!isAppError(error)) throw error;
    if (error.code !== code) {
      throw new Error(`Mong đợi AppError ${code} nhưng nhận ${error.code}: ${error.message}`);
    }
    if (status !== undefined && error.status !== status) {
      throw new Error(`Mong đợi status ${status} cho ${code} nhưng nhận ${error.status}`);
    }
    return error;
  }
  throw new Error(`Mong đợi AppError ${code} nhưng thao tác thành công.`);
}

export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}
