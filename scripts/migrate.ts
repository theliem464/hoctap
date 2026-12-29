/**
 * Chạy migration SQL trong db/migrations.
 * - Không có DATABASE_URL: migrate PGlite tại .data/pgdata (PGLITE_DATA_DIR).
 * - Có DATABASE_URL: migrate PostgreSQL thật (dùng trước khi deploy).
 *
 * Cách chạy: npm run db:migrate
 */
import { createDb } from '../src/lib/db';
import { runMigrations } from '../src/lib/db/migrate';
import { loadEnvLocal } from './load-env';

async function main(): Promise<void> {
  loadEnvLocal();
  const db = await createDb({ migrate: false });
  const target = db.driver === 'postgres' ? 'PostgreSQL (DATABASE_URL)' : 'PGlite (.data/pgdata)';
  try {
    const applied = await runMigrations(db);
    if (applied.length === 0) {
      console.log(`[db:migrate] ${target}: schema đã cập nhật, không có migration mới.`);
    } else {
      console.log(`[db:migrate] ${target}: đã áp dụng ${applied.length} migration:`);
      for (const file of applied) console.log(`  - ${file}`);
    }
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('[db:migrate] Lỗi:', error);
  process.exitCode = 1;
});
