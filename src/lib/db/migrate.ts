import fs from 'node:fs/promises';
import path from 'node:path';
import type { Db } from './types';

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

/**
 * Chạy các file SQL trong db/migrations theo thứ tự tên file.
 * Mỗi migration chạy trong transaction và được ghi nhận vào schema_migrations.
 */
export async function runMigrations(db: Db, dir: string = MIGRATIONS_DIR): Promise<string[]> {
  // Chỉ tạo bảng khi thật sự chưa có: role ứng dụng trên Supabase (vohoc_app) chỉ có quyền DML,
  // không có CREATE trên schema public, nhưng vẫn cần chạy kiểm tra "đã đủ migration chưa".
  const existing = await db.query<{ table: string | null }>(
    `SELECT to_regclass('public.schema_migrations')::text AS "table"`,
  );
  if (!existing[0]?.table) {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);
  }

  const files = (await fs.readdir(/*turbopackIgnore: true*/ dir)).filter((f) => f.endsWith('.sql')).sort();
  const appliedRows = await db.query<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.version));
  const freshlyApplied: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await fs.readFile(path.join(/*turbopackIgnore: true*/ dir, file), 'utf8');
    await db.tx(async (tx) => {
      await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
    });
    freshlyApplied.push(file);
  }
  return freshlyApplied;
}
