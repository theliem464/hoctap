/**
 * Seed dữ liệu demo lên PostgreSQL thật (Supabase / production) qua DATABASE_URL.
 *
 * - Chỉ chạy khi có DATABASE_URL (trong .env.local hoặc biến môi trường shell).
 * - Idempotent: nếu DB đã có người dùng thì bỏ qua phần seed.
 * - Đồng thời ghi bytes của 2 tệp mẫu vào bảng file_blobs để các attachment mẫu vẫn xem được
 *   khi app chạy với STORAGE_DRIVER=db (Vercel/serverless).
 *
 * Cách chạy: npm run db:seed:remote
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createDb } from '../src/lib/db';
import { seedDatabase } from '../src/lib/db/seed';
import { writeDbBlob } from '../src/lib/storage';
import { loadEnvLocal } from './load-env';

const SEED_BLOBS: Array<[storageKey: string, assetFile: string]> = [
  ['seed-de-thi-giua-ky-giai-tich-1.pdf', 'de-thi-giua-ky-giai-tich-1.pdf'],
  ['seed-loi-giai-cau-3.png', 'loi-giai-cau-3.png'],
];

async function main(): Promise<void> {
  loadEnvLocal();
  if (!process.env.DATABASE_URL?.trim()) {
    console.error('[db:seed:remote] Cần DATABASE_URL (PostgreSQL/Supabase). Với PGlite local hãy dùng `npm run db:reset`.');
    process.exitCode = 1;
    return;
  }
  const db = await createDb({ migrate: true });
  try {
    if (db.driver !== 'postgres') {
      console.error('[db:seed:remote] DATABASE_URL không trỏ tới PostgreSQL — hủy.');
      process.exitCode = 1;
      return;
    }
    const { seeded } = await seedDatabase(db, { storageDir: process.env.STORAGE_LOCAL_DIR || 'storage/uploads' });
    console.log(seeded ? '[db:seed:remote] Đã seed dữ liệu demo lên PostgreSQL.' : '[db:seed:remote] DB đã có dữ liệu — bỏ qua seed.');

    // Tệp mẫu: lưu bytes vào file_blobs để /api/files/[id] phục vụ được khi STORAGE_DRIVER=db.
    const assetsDir = path.join(process.cwd(), 'seed-assets');
    for (const [storageKey, assetFile] of SEED_BLOBS) {
      const bytes = new Uint8Array(await fs.readFile(path.join(/*turbopackIgnore: true*/ assetsDir, assetFile)));
      await writeDbBlob(db, storageKey, bytes);
    }
    console.log('[db:seed:remote] Đã đồng bộ 2 tệp mẫu vào file_blobs.');
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('[db:seed:remote] Lỗi:', error);
  process.exitCode = 1;
});
