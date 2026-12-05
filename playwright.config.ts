import { defineConfig, devices } from '@playwright/test';

const CI = !!process.env.CI;
const PORT = 4173;

/**
 * End-to-end tests run against the e2e build (`npm run build:e2e`): the production build plus test hooks
 * (window.waymark). `npm run e2e` builds it and runs everything except the performance checks;
 * `npm run e2e:perf` runs those against the 10× library.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    timezoneId: 'America/Los_Angeles',
    locale: 'en-US',
    trace: 'off',
  },
  projects: [
    { name: 'desktop', testIgnore: [/perf\.spec/, /phone\.spec/] },
    { name: 'phone', testMatch: /phone\.spec/, use: { ...devices['Pixel 7'] } },
    { name: 'perf', testMatch: /perf\.spec/, timeout: 600_000 },
  ],
  webServer: {
    command: `npx vite preview --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
  },
});
