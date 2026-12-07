import { type INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type Queue } from 'bullmq';
import { type Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newPublicId } from '../src/common/crypto';
import { BotService } from '../src/modules/bot/bot.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { MAINTENANCE } from '../src/queues/queues.module';
import { REDIS } from '../src/redis/redis.module';
import { WorkerModule } from '../src/worker.module';

async function waitFor<T>(fn: () => Promise<T | null | undefined>, timeoutMs = 8000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > until) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe('worker process (TZ 9.2)', () => {
  let ctx: INestApplicationContext;
  let prisma: PrismaService;
  const sentAt: number[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    ctx = moduleRef.createNestApplication();
    prisma = ctx.get(PrismaService);
    await ctx.get<Redis>(REDIS).flushdb();
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`,
    );
    ctx.get(BotService).bot.api.config.use(async (_prev, method) => {
      if (method === 'sendMessage') sentAt.push(Date.now());
      return {
        ok: true,
        result: { message_id: 1, date: 0, chat: { id: 1, type: 'private' } },
      } as never;
    });
    await ctx.init();
  });
  afterAll(() => ctx.close());

  it('delivers queued notifications through BullMQ, one per second to the same chat', async () => {
    const user = await prisma.user.create({
      data: { publicId: newPublicId(), displayName: 'Muallif' },
    });
    await prisma.telegramIdentity.create({
      data: { userId: user.id, telegramId: 9001n, botStartedAt: new Date() },
    });
    const service = ctx.get(NotificationsService);
    for (const friendName of ['A', 'B']) {
      expect(
        await service.notify(user.id, 'quiz_answer', {
          publicId: 'AAAAAAAAAA',
          friendName,
          score: 1,
          total: 10,
        }),
      ).toBe('queued');
    }
    await waitFor(
      async () => (await prisma.notification.count({ where: { status: 'sent' } })) === 2,
    );
    expect(sentAt).toHaveLength(2);
    expect(Math.abs(sentAt[1]! - sentAt[0]!)).toBeGreaterThanOrEqual(900);
  });

  it('registers the nightly question quality job', async () => {
    const queue = ctx.get<Queue>(MAINTENANCE);
    const schedulers = await queue.getJobSchedulers();
    expect(schedulers.map((s) => s.key)).toContain('question-quality');
  });
});
