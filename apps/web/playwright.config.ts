import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a running API (port 4000) and web dev server (5173).
 * Start both with `npm run dev` from the repository root, then `npm run test:e2e -w apps/web`.
 * Set E2E_CHROME=/path/to/chrome to use an installed Chrome instead of Playwright's Chromium.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
    ...(process.env.E2E_CHROME ? { launchOptions: { executablePath: process.env.E2E_CHROME } } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
});
