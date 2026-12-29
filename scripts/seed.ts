/**
 * Seed dữ liệu demo tiếng Việt (tài khoản, môn học, bài đăng, lời giải, bình luận...).
 * Idempotent: nếu DB đã có người dùng thì bỏ qua. Chỉ dùng cho PGlite local.
 *
 * Cách chạy: npm run db:seed   (muốn làm sạch trước thì dùng npm run db:reset)
 */
import { createDb } from '../src/lib/db';
import { seedDatabase } from '../src/lib/db/seed';
import { loadEnvLocal } from './load-env';

async function main(): Promise<void> {
  loadEnvLocal();
  if (process.env.DATABASE_URL?.trim()) {
    console.error(
      '[db:seed] Seed demo chỉ dành cho PGlite local. Hãy bỏ DATABASE_URL (hoặc dùng PGLITE_DATA_DIR) khi chạy seed.',
    );
    process.exitCode = 1;
    return;
  }
  const db = await createDb({ migrate: true });
  try {
    const { seeded } = await seedDatabase(db, { storageDir: process.env.STORAGE_LOCAL_DIR });
    if (seeded) {
      console.log('[db:seed] Đã seed dữ liệu demo vào PGlite.');
      console.log('  Tài khoản demo: an@vohoc.vn / User@12345 (user), mod@vohoc.vn / Mod@12345 (moderator), admin@vohoc.vn / Admin@12345 (admin)');
    } else {
      console.log('[db:seed] DB đã có dữ liệu — bỏ qua. Dùng `npm run db:reset` để xóa và seed lại từ đầu.');
    }
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('[db:seed] Lỗi:', error);
  process.exitCode = 1;
});
