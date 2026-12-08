import { defineConfig, devices } from '@playwright/test';

const webPort = Number(process.env.WEB_E2E_PORT ?? 3100);
// The web build rewrites /api to API_ORIGIN (default http://localhost:4000), so the API listens there.
const apiPort = 4000;

/** Bot token the e2e API trusts; e2e tests sign fake Mini App initData with it. */
export const E2E_BOT_TOKEN = '123456:E2E-test-token';

export const E2E_ADMIN_EMAIL = 'e2e-admin@davra.test';
export const E2E_SPONSOR_EMAIL = 'e2e-sponsor-user@davra.test';
export const E2E_SPONSOR_PASSWORD = 'E2e-Sponsor-Password-2027';
export const E2E_STAFF_EMAIL = 'e2e-staff@davra.test';
export const E2E_STAFF_PASSWORD = 'E2e-Staff-Password-2027';
export const E2E_ADMIN_PASSWORD = 'E2e-Temp-Password-2027';

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgresql://davra:davra@localhost:5432/davra_test?schema=public';
export const E2E_REDIS_URL = process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/2';

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${webPort}`,
  },
  projects: [{ name: 'mobile-chrome', use: { ...devices['Pixel 7'], locale: 'uz-UZ' } }],
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: '../api',
      port: apiPort,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        NODE_ENV: 'test',
        PORT: String(apiPort),
        DATABASE_URL: E2E_DATABASE_URL,
        REDIS_URL: E2E_REDIS_URL,
        WEB_ORIGINS: `http://localhost:${webPort}`,
        JWT_SECRET: 'e2e-jwt-secret-e2e-jwt-secret-123456',
        TOKEN_PEPPER: 'e2e-pepper-e2e-pepper-e2e-pepper-1234',
        TELEGRAM_BOT_TOKEN: E2E_BOT_TOKEN,
        TELEGRAM_BOT_USERNAME: 'davra_e2e_bot',
      },
    },
    {
      command: `pnpm exec next start --port ${webPort}`,
      port: webPort,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
