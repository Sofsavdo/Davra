import { defineConfig, env } from 'prisma/config';

// Prisma 7 no longer reads .env by itself; load it when present (CI passes real env vars instead).
try {
  process.loadEnvFile?.('.env');
} catch {
  // no .env file — rely on the process environment
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node dist/seed/seed.js',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
