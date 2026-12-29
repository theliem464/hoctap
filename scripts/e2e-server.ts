/**
 * Server phục vụ Playwright E2E:
 * 1. Xóa + seed lại DB PGlite riêng cho E2E (.data/e2e-pgdata) và thư mục storage riêng.
 * 2. Chạy `next start` (bản build production) với các biến môi trường cô lập.
 *
 * Được Playwright khởi động tự động qua `webServer` trong playwright.config.ts.
 * Chạy tay: npx tsx scripts/e2e-server.ts
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createDb } from '../src/lib/db';
import { seedDatabase } from '../src/lib/db/seed';

const PORT = process.env.E2E_PORT || '3100';
const dataDir = path.join(process.cwd(), '.data', 'e2e-pgdata');
const storageDir = path.join(process.cwd(), 'storage', 'e2e-uploads');

async function main(): Promise<void> {
  await fs.rm(dataDir, { recursive: true, force: true });
  await fs.rm(storageDir, { recursive: true, force: true });

  const db = await createDb({ dataDir, migrate: true });
  try {
    const { seeded } = await seedDatabase(db, { storageDir });
    if (!seeded) throw new Error('Không seed được dữ liệu E2E.');
  } finally {
    await db.close();
  }

  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const child = spawn(process.execPath, [nextBin, 'start', '-p', PORT, '-H', '127.0.0.1'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'production',
      // Ép rỗng để Next không lấy DATABASE_URL từ .env.local (E2E phải dùng PGlite riêng, không đụng DB thật).
      DATABASE_URL: '',
      PGLITE_DATA_DIR: dataDir,
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: storageDir,
      SEED_ON_EMPTY: 'false',
      AUTH_SECRET: process.env.AUTH_SECRET || 'vohoc-e2e-auth-secret-0123456789abcdef',
      UPLOAD_SIGNING_SECRET: process.env.UPLOAD_SIGNING_SECRET || 'vohoc-e2e-upload-secret-0123456789abcdef',
    },
  });

  const forward = (signal: NodeJS.Signals): void => {
    if (!child.killed) child.kill(signal);
  };
  process.on('SIGTERM', () => forward('SIGTERM'));
  process.on('SIGINT', () => forward('SIGINT'));
  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error('[e2e-server] Lỗi:', error);
  process.exit(1);
});
