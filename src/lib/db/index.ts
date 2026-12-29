import path from 'node:path';
import type { Db, DbClient, DbDriver } from './types';
import { runMigrations } from './migrate';

export type { Db, DbClient, DbDriver } from './types';

export interface CreateDbOptions {
  /** Đường dẫn thư mục dữ liệu PGlite. Bỏ trống + memory=true để dùng DB trong RAM. */
  dataDir?: string;
  memory?: boolean;
  /** Chạy migration ngay sau khi tạo. Mặc định true. */
  migrate?: boolean;
  /** Seed dữ liệu demo (chỉ dùng cho PGlite). Mặc định false. */
  seed?: boolean;
  storageDir?: string;
}

function pgliteDataDir(): string {
  return process.env.PGLITE_DATA_DIR || path.join(process.cwd(), '.data', 'pgdata');
}

async function createPgliteDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { unaccent } = await import('@electric-sql/pglite/contrib/unaccent');
  if (dataDir) {
    // PGlite chỉ tự tạo thư mục cuối cùng, không tạo thư mục cha lồng nhau (vd .data/pgdata) → tự mkdir trước.
    const fs = await import('node:fs/promises');
    await fs.mkdir(dataDir, { recursive: true });
  }
  const pg = dataDir ? new PGlite({ dataDir, extensions: { unaccent } }) : new PGlite({ extensions: { unaccent } });

  const client: DbClient = {
    async query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []) {
      const result = await pg.query<T>(sql, params);
      return result.rows;
    },
    async exec(sql: string) {
      await pg.exec(sql);
    },
  };

  return {
    driver: 'pglite',
    ...client,
    async tx<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      return pg.transaction(async (t) =>
        fn({
          async query<R extends Record<string, unknown>>(sql: string, params: unknown[] = []) {
            const result = await t.query<R>(sql, params);
            return result.rows;
          },
          async exec(sql: string) {
            await t.exec(sql);
          },
        }),
      );
    },
    async close() {
      await pg.close();
    },
  };
}

async function createPostgresDb(connectionString: string): Promise<Db> {
  const { Pool } = await import('pg');
  const pool = new Pool({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  // Tránh unhandled error làm sập process khi Postgres restart.
  pool.on('error', (err) => {
    console.error('[db] postgres pool error:', err.message);
  });

  const client: DbClient = {
    async query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []) {
      const result = await pool.query<T>(sql, params);
      return result.rows;
    },
    async exec(sql: string) {
      await pool.query(sql);
    },
  };

  return {
    driver: 'postgres',
    ...client,
    async tx<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const conn = await pool.connect();
      try {
        await conn.query('BEGIN');
        const result = await fn({
          async query<R extends Record<string, unknown>>(sql: string, params: unknown[] = []) {
            const r = await conn.query<R>(sql, params);
            return r.rows;
          },
          async exec(sql: string) {
            await conn.query(sql);
          },
        });
        await conn.query('COMMIT');
        return result;
      } catch (error) {
        await conn.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        conn.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

/**
 * Tạo một kết nối DB độc lập (dùng cho test, script, seed).
 * Không đụng tới singleton của Next.js.
 */
export async function createDb(options: CreateDbOptions = {}): Promise<Db> {
  const connectionString = process.env.DATABASE_URL?.trim();
  let db: Db;

  if (connectionString && !options.memory && !options.dataDir) {
    db = await createPostgresDb(connectionString);
  } else {
    const dataDir = options.memory ? undefined : (options.dataDir ?? pgliteDataDir());
    db = await createPgliteDb(dataDir);
  }

  // PGlite local/test: tự chạy migration khi khởi tạo (trừ khi migrate=false).
  // PostgreSQL thật (production/Supabase): chỉ chạy migration khi được yêu cầu rõ ràng (migrate: true)
  // hoặc qua `npm run db:migrate` — runtime serverless không đọc file migration và không cần quyền DDL.
  if (options.migrate === true || (options.migrate !== false && db.driver !== 'postgres')) {
    await runMigrations(db);
  }

  if (options.seed) {
    if (db.driver !== 'pglite') {
      throw new Error('Seed demo chỉ chạy trên PGlite. Dùng script riêng nếu muốn seed PostgreSQL thật.');
    }
    const { seedDatabase } = await import('./seed');
    await seedDatabase(db, { storageDir: options.storageDir });
  }
  return db;
}

type GlobalDb = typeof globalThis & { __vohocDbPromise?: Promise<Db> };
const globalForDb = globalThis as GlobalDb;

/**
 * Singleton DB cho runtime Next.js.
 * - Có DATABASE_URL: dùng PostgreSQL thật.
 * - Không có: PGlite lưu tại .data/pgdata, tự động migrate + seed lần đầu.
 */
export async function getDb(): Promise<Db> {
  if (!globalForDb.__vohocDbPromise) {
    globalForDb.__vohocDbPromise = (async () => {
      const db = await createDb();
      if (db.driver === 'pglite' && process.env.SEED_ON_EMPTY !== 'false') {
        const [row] = await db.query<{ count: string | number }>('SELECT count(*)::int AS count FROM users');
        if (Number(row?.count ?? 0) === 0) {
          const { seedDatabase } = await import('./seed');
          await seedDatabase(db);
        }
      }
      return db;
    })().catch((error) => {
      globalForDb.__vohocDbPromise = undefined;
      throw error;
    });
  }
  return globalForDb.__vohocDbPromise;
}

/** Chỉ dùng cho test muốn reset singleton. */
export async function resetGlobalDb(): Promise<void> {
  if (globalForDb.__vohocDbPromise) {
    const db = await globalForDb.__vohocDbPromise.catch(() => undefined);
    globalForDb.__vohocDbPromise = undefined;
    await db?.close().catch(() => undefined);
  }
}
