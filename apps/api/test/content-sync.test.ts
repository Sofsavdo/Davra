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

  it('never undoes an admin edit of a question or a season date', async () => {
    const sync = app.get(ContentSyncService);
    await sync.sync();
    const biz = await prisma.bizQuestion.findFirstOrThrow({ where: { lang: 'uz' } });
    const blitz = await prisma.blitzQuestion.findFirstOrThrow({});
    const season = await prisma.season.findFirstOrThrow({ where: { code: 'new_year_2027' } });
    const endsAt = new Date('2027-02-01T00:00:00Z');
    await prisma.bizQuestion.update({
      where: { id: biz.id },
      data: { text: 'Edited by staff', status: 'retired' },
    });
    await prisma.blitzQuestion.update({
      where: { id: blitz.id },
      data: { correct: 3 - blitz.correct },
    });
    await prisma.season.update({ where: { id: season.id }, data: { endsAt } });

    await sync.sync();

    const bizAfter = await prisma.bizQuestion.findUniqueOrThrow({ where: { id: biz.id } });
    expect(bizAfter.text).toBe('Edited by staff');
    expect(bizAfter.status).toBe('retired');
    const blitzAfter = await prisma.blitzQuestion.findUniqueOrThrow({ where: { id: blitz.id } });
    expect(blitzAfter.correct).toBe(3 - blitz.correct);
    const seasonAfter = await prisma.season.findUniqueOrThrow({ where: { id: season.id } });
    expect(seasonAfter.endsAt.toISOString()).toBe(endsAt.toISOString());
  });
});
