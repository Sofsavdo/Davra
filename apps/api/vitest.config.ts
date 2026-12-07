import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Integration tests use a separate database (.env.test locally, real env vars in CI).
try {
  process.loadEnvFile('.env.test');
} catch {
  // no .env.test — CI provides DATABASE_URL and REDIS_URL
}

// SWC emits decorator metadata, which NestJS dependency injection needs (esbuild does not).
export default defineConfig({
  test: {
    globals: false,
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    globalSetup: ['test/global-setup.ts'],
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? '',
      REDIS_URL: process.env.REDIS_URL ?? '',
      // Fixed test bot identity: tests sign initData with this token (test/helpers/app.ts).
      TELEGRAM_BOT_TOKEN: '123456:TEST-integration-token',
      TELEGRAM_BOT_USERNAME: 'davra_test_bot',
      TELEGRAM_BOT_MODE: 'webhook',
      TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret-0123456789',
      WEB_BASE_URL: 'https://davra.test',
      JWT_SECRET: process.env.JWT_SECRET ?? 'test-jwt-secret-test-jwt-secret-1234',
      TOKEN_PEPPER: process.env.TOKEN_PEPPER ?? 'test-pepper-test-pepper-test-pepper-1234',
    },
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
