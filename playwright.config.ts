import { defineConfig, devices } from '@playwright/test';

const PORT = process.env.E2E_PORT || '3100';
export const E2E_BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * E2E smoke: chạy trên bản build production với DB PGlite riêng (.data/e2e-pgdata),
 * tự seed lại mỗi lần chạy. Cần build trước: `npm run test:e2e` đã gộp sẵn `next build`.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: E2E_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'vi-VN',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx tsx scripts/e2e-server.ts',
    url: E2E_BASE_URL,
    timeout: 180_000,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
