import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PrismaService } from '../../src/prisma/prisma.service';
import { REDIS } from '../../src/redis/redis.module';
import { TasksService } from '../../src/modules/tasks/tasks.service';

/** Must match TELEGRAM_BOT_TOKEN in vitest.config.ts. */
export const TEST_BOT_TOKEN = '123456:TEST-integration-token';

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

/** Empties every table (TRUNCATE skips the append-only row triggers) and the test Redis DB. */
export async function resetState(app: INestApplication): Promise<void> {
  const prisma = app.get(PrismaService);
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length > 0) {
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
  }
  await app.get<Redis>(REDIS).flushdb();
  // Each instance keeps the active tasks for a few seconds; a fresh database starts without them.
  app.get(TasksService, { strict: false }).invalidate();
}
