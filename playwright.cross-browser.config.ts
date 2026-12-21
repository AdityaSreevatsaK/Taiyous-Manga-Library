import { defineConfig, devices } from '@playwright/test';

/** Limited Firefox and WebKit regression suite; full Chromium suite remains mandatory. */
export default defineConfig({
  testDir: './e2e',
  testMatch: ['cross-browser.spec.ts','scroll-spine.spec.ts'],
  timeout: 30000,
  expect: { timeout: 9000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  // Keep one diagnostic representation: console output plus raw failure files.
  reporter: 'list',
  outputDir: 'test-results/cross-browser',
  projects: [
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
