import fs from 'node:fs';
import path from 'node:path';

/**
 * Nạp `.env.local` (nếu có) vào process.env cho các script chạy bằng tsx (migrate/seed/reset).
 * Biến đã được đặt sẵn trong shell luôn được ưu tiên (không ghi đè).
 * Next.js tự nạp `.env.local` cho app; helper này giúp `npm run db:migrate` dùng cùng DATABASE_URL.
 */
export function loadEnvLocal(): void {
  const file = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(file)) return;
  const content = fs.readFileSync(file, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2) {
      const first = value[0];
      const last = value[value.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
