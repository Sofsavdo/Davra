import { SEED_WORDS } from '../src/seed/word-top-seed';
import { normalizeWord } from '../src/modules/word-top/word-top-rules';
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
import { seedWordTop } from '../src/seed/seed-word-top';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

describe("SO'Z TOP (TZ 4.4, 13.2.1)", () => {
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
    await seedWordTop(prisma);
  });
  afterAll(() => app.close());

  const person = async () => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `wt${String(n).padStart(6, '0')}`, displayName: `W${n}` },
    });
  };
  const later = (ms: number) => new Date(Date.now() + ms);
  const privateOf = async (sessionId: string) =>
    (await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } }))
      .privateState as Record<string, unknown>;

  describe('letters mode', () => {
    it('deals shuffled letters and never sends the word list', async () => {
      const user = await person();
      const s = await engine.start(user.id, 'word_top', { mode: 'letters', lang: 'en' });
      const letters = s.state.letters as string[];
      expect(letters.length).toBeGreaterThanOrEqual(6);
      expect(s.state.durationSec).toBe(90);
      expect(s.state.possible as number).toBeGreaterThanOrEqual(4);
      const body = JSON.stringify(s.state);
      expect(body).not.toMatch(/valid|seed/i);
      const priv = await privateOf(s.sessionId);
      expect([...String(priv.seed)].sort()).toEqual([...letters].sort());
    });

    it('scores valid words once, ignores junk and rewards the full word', async () => {
      const user = await person();
      const s = await engine.start(user.id, 'word_top', { mode: 'letters', lang: 'en' });
      const priv = await privateOf(s.sessionId);
      const valid = priv.valid as string[];
      const seed = String(priv.seed);
      const others = valid.filter((w) => w !== seed).slice(0, 2);
      const done = await engine.complete(
        user.id,
        s.sessionId,
        s.token,
        { words: [seed.toUpperCase(), ...others, others[0], 'qqqq', 'zz', 7], score: 99999 },
        later(30_000),
      );
      const expected =
        (seed.length - 2) * 10 + 50 + others.reduce((sum, w) => sum + (w.length - 2) * 10, 0);
      expect(done.score).toBe(expected);
      expect(done.result).toMatchObject({ words: 1 + others.length, usedSeed: true });
      expect(done.suspicious).toBe(false);
      expect(done.xpGranted).toBe(10);
    });

    it('does not pay for words the letters cannot build, even real ones', async () => {
      const user = await person();
      const s = await engine.start(user.id, 'word_top', { mode: 'letters', lang: 'ru' });
      const done = await engine.complete(
        user.id,
        s.sessionId,
        s.token,
        { words: ['planet', 'garden'] },
        later(10_000),
      );
      expect(done.score).toBe(0);
    });

    it('deals an Uzbek round from the hand-checked clusters', async () => {
      const user = await person();
      const s = await engine.start(user.id, 'word_top', { mode: 'letters', lang: 'uz' });
      const letters = s.state.letters as string[];
      expect(letters.length).toBeGreaterThanOrEqual(6);
      expect(letters.length).toBeLessThanOrEqual(7);
      expect(s.state.possible).toBeGreaterThanOrEqual(4);
    });

    it('refuses a language whose dictionary is too thin', async () => {
      const user = await person();
      // keep the seed words, hide them for this check only
      await prisma.wordBank.updateMany({ where: { lang: 'uz' }, data: { lang: 'xx' } });
      try {
        await expect(
          engine.start(user.id, 'word_top', { mode: 'letters', lang: 'uz' }),
        ).rejects.toMatchObject({ response: { code: 'WORD_NOT_ENOUGH' } });
      } finally {
        await prisma.wordBank.updateMany({ where: { lang: 'xx' }, data: { lang: 'uz' } });
      }
    });
  });

  describe('translation mode', () => {
    it('asks for translations with four distinct options and no key', async () => {
      const user = await person();
      const s = await engine.start(user.id, 'word_top', {
        mode: 'translate',
        from: 'en',
        to: 'uz',
      });
      const questions = s.state.questions as { id: string; text: string; options: string[] }[];
      expect(questions.length).toBeGreaterThanOrEqual(10);
      for (const q of questions) expect(new Set(q.options).size).toBe(4);
      expect(JSON.stringify(s.state)).not.toMatch(/correct|key/i);
    });

    it('scores correct translations with a speed bonus and flags impossible speed', async () => {
      const user = await person();
      const s = await engine.start(user.id, 'word_top', {
        mode: 'translate',
        from: 'ru',
        to: 'en',
      });
      const key = (await privateOf(s.sessionId)).key as { id: string; correct: number }[];
      const answers = key.slice(0, 10).map((k) => ({ q: k.id, choice: k.correct, ms: 1500 }));
      const done = await engine.complete(user.id, s.sessionId, s.token, { answers }, later(20_000));
      expect(done.score).toBe(10 * (10 + 7));
      expect(done.suspicious).toBe(false);

      const s2 = await engine.start(user.id, 'word_top', {
        mode: 'translate',
        from: 'ru',
        to: 'en',
      });
      const key2 = (await privateOf(s2.sessionId)).key as { id: string; correct: number }[];
      const fast = key2.slice(0, 10).map((k) => ({ q: k.id, choice: k.correct, ms: 50 }));
      const flagged = await engine.complete(
        user.id,
        s2.sessionId,
        s2.token,
        { answers: fast },
        later(10_000),
      );
      expect(flagged.suspicious).toBe(true);
      expect(flagged.xpGranted).toBe(0);
    });

    it('validates mode and languages', async () => {
      const user = await person();
      await expect(engine.start(user.id, 'word_top', {})).rejects.toMatchObject({
        response: { code: 'WORD_MODE' },
      });
      await expect(
        engine.start(user.id, 'word_top', { mode: 'translate', from: 'en', to: 'en' }),
      ).rejects.toMatchObject({ response: { code: 'WORD_LANG' } });
    });
  });

  it('is a live game that the admin can switch off', async () => {
    expect((await settings.games()).find((g) => g.code === 'word_top')?.live).toBe(true);
    const user = await person();
    await settings.setGame('word_top', {
      enabled: false,
      xpReward: 10,
      attemptLimit: 0,
      durationSec: 0,
    });
    settings.invalidate();
    await expect(
      engine.start(user.id, 'word_top', { mode: 'letters', lang: 'en' }),
    ).rejects.toMatchObject({ response: { code: 'GAME_DISABLED' } });
  });

  describe('admin word bank', () => {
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
        .post('/api/v1/admin/words/import')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({ csv, dryRun });

    it('imports words and pairs, normalizes apostrophes, skips duplicates, rejects bad files', async () => {
      const cookie = await signIn('super_admin');
      const ok = await post(cookie, 'lang,word\nuz,YO‘L\nuz,yol\nen,garden\n').expect(201);
      expect(ok.body).toMatchObject({ rows: 3, added: 1, applied: true });
      expect(await prisma.wordBank.count({ where: { lang: 'uz', word: 'yol' } })).toBe(1);

      const pairs = await post(cookie, 'from_lang,word,to_lang,translation\nen,tree,uz,daraxt\n');
      expect(pairs.body).toMatchObject({ rows: 1, added: 1, applied: true });

      const bad = await post(cookie, 'lang,word\nxx,hello\nen,a1b2\nen,ab\n').expect(201);
      expect(bad.body.applied).toBe(false);
      expect(bad.body.errors).toEqual([
        { line: 2, reason: 'lang' },
        { line: 3, reason: 'word letters' },
        { line: 4, reason: 'word length' },
      ]);

      const stats = await http().get('/api/v1/admin/words/stats').set('Cookie', cookie).expect(200);
      const seededUz = new Set(SEED_WORDS.uz.map(normalizeWord)).size;
      expect(stats.body.words).toContainEqual({ lang: 'uz', count: seededUz + 1 });
    });

    it('is closed to roles without content permissions', async () => {
      const cookie = await signIn('analyst');
      await post(cookie, 'lang,word\n').expect(403);
    });
  });
});
