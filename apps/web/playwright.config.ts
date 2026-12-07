import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.WEB_E2E_PORT ?? 3100);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${port}`,
  },
  projects: [{ name: 'mobile-chrome', use: { ...devices['Pixel 7'], locale: 'uz-UZ' } }],
  webServer: {
    command: `pnpm exec next start --port ${port}`,
    port,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
