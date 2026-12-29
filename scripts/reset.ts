/**
 * Xóa sạch dữ liệu PGlite local rồi migrate + seed lại từ đầu.
 * An toàn: từ chối chạy nếu đang đặt DATABASE_URL (tránh xóa nhầm PostgreSQL thật).
 *
 * Cách chạy: npm run db:reset
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createDb } from '../src/lib/db';
import { seedDatabase } from '../src/lib/db/seed';
import { loadEnvLocal } from './load-env';

async function main(): Promise<void> {
  loadEnvLocal();
  if (process.env.DATABASE_URL?.trim()) {
    console.error('[db:reset] Từ chối chạy khi DATABASE_URL đang được đặt (kể cả trong .env.local) — script này chỉ xóa PGlite local.');
    console.error('           Muốn reset PGlite local: tạm bỏ DATABASE_URL khỏi .env.local (hoặc xóa dòng đó) rồi chạy lại.');
    console.error('           Với PostgreSQL thật, hãy tự backup rồi DROP/CREATE database và chạy `npm run db:migrate`.');
    process.exitCode = 1;
    return;
  }
  const dataDir = process.env.PGLITE_DATA_DIR || path.join(process.cwd(), '.data', 'pgdata');
  await fs.rm(dataDir, { recursive: true, force: true });
  console.log(`[db:reset] Đã xóa thư mục dữ liệu: ${dataDir}`);

  const db = await createDb({ dataDir, migrate: true });
  try {
    const { seeded } = await seedDatabase(db, { storageDir: process.env.STORAGE_LOCAL_DIR });
    console.log(seeded ? '[db:reset] Đã migrate + seed lại dữ liệu demo.' : '[db:reset] Đã migrate (DB không seed thêm).');
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('[db:reset] Lỗi:', error);
  process.exitCode = 1;
});
