import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { GameEngineService } from '../src/modules/game-engine/game-engine.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { seedBlitz } from '../src/seed/seed-blitz';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

describe('BLITZ QUIZ (TZ 4.4, 7.4, 13.2.1)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let engine: GameEngineService;
  let settings: SettingsService;
  let redis: Redis;
  let n = 0;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    engine = app.get(GameEngineService);
    settings = app.get(SettingsService);
    redis = app.get<Redis>(REDIS);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
    await seedAdmin(prisma);
    await seedBlitz(prisma);
  });
  afterAll(() => app.close());

  const person = async () => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `bl${String(n).padStart(6, '0')}`, displayName: `B${n}` },
    });
  };
  const later = (ms: number) => new Date(Date.now() + ms);

  /** What a diligent client sends: every question answered correctly, 2 s each. */
  const perfect = async (sessionId: string, ms = 2000) => {
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    return key.slice(0, 10).map((k) => ({ q: k.id, choice: k.correct, ms }));
  };

  it('seed gives every shipped category enough questions in every language', async () => {
    for (const [category, langs] of [
      ['general', ['uz', 'ru', 'en']],
      ['logic', ['uz', 'ru', 'en']],
      ['english', ['uz', 'ru', 'en']],
    ] as const) {
      for (const lang of langs) {
        const count = await prisma.blitzQuestion.count({ where: { category, lang, active: true } });
        expect(count, `${category}/${lang}`).toBeGreaterThanOrEqual(10);
      }
    }
    // Every seeded key points at its own correct text: re-seeding must not shift it.
    const q = await prisma.blitzQuestion.findFirstOrThrow({
      where: { category: 'general', lang: 'en', text: { startsWith: 'How many continents' } },
    });
    expect(q.options[q.correct]).toBe('7');
    const before = await prisma.blitzQuestion.count();
    await seedBlitz(prisma);
    expect(await prisma.blitzQuestion.count()).toBe(before);
    // It seeds thousands of rows twice, so it needs more than the default 5 s when the machine is busy.
  }, 60_000);

  it('deals questions without the key and keeps the key on the server', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz', { category: 'general', lang: 'en' });
    const body = JSON.stringify(s.state);
    expect(body).not.toMatch(/"(correct|key)"/i);
    expect(s.state.durationSec).toBe(60);
    // the round deals up to 60 questions of the pool: more than a minute's worth, so no repeats mid-round
    expect((s.state.questions as unknown[]).length).toBeGreaterThanOrEqual(40);
    expect((s.state.questions as unknown[]).length).toBeLessThanOrEqual(60);
    const stored = await prisma.gameSession.findUniqueOrThrow({ where: { id: s.sessionId } });
    expect(JSON.stringify(stored.privateState)).toContain('correct');
  });

  it('scores on the server, grants XP once and ranks a faster player higher', async () => {
    const slow = await person();
    const fast = await person();
    const a = await engine.start(slow.id, 'blitz', { category: 'general', lang: 'en' });
    const b = await engine.start(fast.id, 'blitz', { category: 'general', lang: 'en' });
    const slowDone = await engine.complete(
      slow.id,
      a.sessionId,
      a.token,
      { answers: await perfect(a.sessionId, 4000), score: 99999 },
      later(40_000),
    );
    const fastDone = await engine.complete(
      fast.id,
      b.sessionId,
      b.token,
      { answers: await perfect(b.sessionId, 1000) },
      later(15_000),
    );
    expect(slowDone.suspicious).toBe(false);
    expect(fastDone.score).toBeGreaterThan(slowDone.score);
    expect(slowDone.score).toBeLessThan(500); // the client's own `score` is ignored
    expect(fastDone.xpGranted).toBe(10);
    // the helper answers the first ten; the rest of the dealt pool stays unanswered
    const dealt = (b.state.questions as unknown[]).length;
    expect(fastDone.result).toMatchObject({ correct: 10, answered: 10, total: dealt });
  });

  it('flags answers under 300 ms: no XP and out of the rankings (TZ 7.4)', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz', { category: 'logic', lang: 'uz' });
    const done = await engine.complete(
      user.id,
      s.sessionId,
      s.token,
      { answers: await perfect(s.sessionId, 100) },
      later(10_000),
    );
    expect(done.suspicious).toBe(true);
    expect(done.xpGranted).toBe(0);
  });

  it('validates the choice of category and language, and the pool size', async () => {
    const user = await person();
    await expect(
      engine.start(user.id, 'blitz', { category: 'nope', lang: 'en' }),
    ).rejects.toMatchObject({
      response: { code: 'BLITZ_CATEGORY' },
    });
    await expect(engine.start(user.id, 'blitz', { category: 'general' })).rejects.toMatchObject({
      response: { code: 'BLITZ_LANG' },
    });
    // CEFR is shipped empty: the content team fills it through the importer.
    await expect(
      engine.start(user.id, 'blitz', { category: 'cefr', lang: 'en', level: 'B1' }),
    ).rejects.toMatchObject({ response: { code: 'BLITZ_NOT_ENOUGH_QUESTIONS' } });
  });

  it('is listed as a live game and can be switched off from the admin config', async () => {
    const games = await settings.games();
    expect(games.find((g) => g.code === 'blitz')?.live).toBe(true);
    const user = await person();
    await settings.setGame('blitz', {
      enabled: false,
      xpReward: 10,
      attemptLimit: 0,
      durationSec: 0,
    });
    settings.invalidate();
    await expect(
      engine.start(user.id, 'blitz', { category: 'general', lang: 'en' }),
    ).rejects.toMatchObject({ response: { code: 'GAME_DISABLED' } });
  });

  describe('admin question bank', () => {
    const signIn = async (roleCode: string) => {
      const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
      await prisma.adminUser.create({
        data: {
          email: `${roleCode}@davra.test`,
          displayName: roleCode,
          passwordHash: await hashPassword(PASSWORD),
          roles: { create: [{ roleId: role.id }] },
        },
      });
      const first = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email: `${roleCode}@davra.test`, password: PASSWORD })
        .expect(200);
      const secret: string = first.body.enroll.secret;
      const keys = await redis.keys('admin:totp:*');
      if (keys.length > 0) await redis.del(...keys);
      const verified = await http()
        .post('/api/v1/admin/auth/verify')
        .send({ challenge: first.body.challenge, code: generateSync({ secret }) })
        .expect(200);
      return (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    };
    const post = (cookie: string, csv: string, dryRun = false) =>
      http()
        .post('/api/v1/admin/blitz/import')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({ csv, dryRun });

    it('imports valid rows, rejects a file with any bad line, and counts per category', async () => {
      const cookie = await signIn('super_admin');
      const head = 'category,level,lang,text,o1,o2,o3,o4,correct\n';
      const good = 'cefr,B1,en,She has lived here ___ 2019.,since,for,from,at,1\n';
      const dry = await post(cookie, head + good, true).expect(201);
      expect(dry.body).toMatchObject({ rows: 1, applied: false, errors: [] });
      expect(await prisma.blitzQuestion.count({ where: { category: 'cefr' } })).toBe(0);

      const bad = await post(cookie, head + good + 'cefr,B1,en,Dup options,a,a,b,c,1\n').expect(
        201,
      );
      expect(bad.body.applied).toBe(false);
      expect(bad.body.errors).toEqual([{ line: 3, reason: 'duplicate options' }]);

      const ok = await post(cookie, head + good).expect(201);
      expect(ok.body.applied).toBe(true);
      const stored = await prisma.blitzQuestion.findFirstOrThrow({ where: { category: 'cefr' } });
      expect(stored).toMatchObject({
        level: 'B1',
        correct: 0,
        options: ['since', 'for', 'from', 'at'],
      });

      const stats = await http().get('/api/v1/admin/blitz/stats').set('Cookie', cookie).expect(200);
      expect(stats.body.counts).toContainEqual({ category: 'cefr', lang: 'en', count: 1 });
    });

    it('keeps the bank closed to roles without content permissions', async () => {
      const cookie = await signIn('analyst');
      await post(cookie, 'category\n').expect(403);
    });
  });
});
