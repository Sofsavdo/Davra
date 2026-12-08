import { type INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ContentSyncService } from '../src/modules/content/content-sync.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

describe('content sync on start-up (production content safety net)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    await resetState(app);
  });
  afterAll(() => app.close());

  it('fills an empty question bank and is safe to run twice', async () => {
    await prisma.blitzQuestion.deleteMany({});
    await prisma.wordBank.deleteMany({});
    const sync = app.get(ContentSyncService);
    const first = await sync.sync();
    expect(first?.blitz).toBeGreaterThan(300);
    const blitz = await prisma.blitzQuestion.count();
    const words = await prisma.wordBank.count();
    expect(words).toBeGreaterThan(100);
    await sync.sync();
    expect(await prisma.blitzQuestion.count()).toBe(blitz);
    expect(await prisma.wordBank.count()).toBe(words);
  });
});
