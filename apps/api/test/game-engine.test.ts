import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GameEngineService } from '../src/modules/game-engine/game-engine.service';
import { type GameDefinition } from '../src/modules/game-engine/game-definition';
import { GameRegistry } from '../src/modules/game-engine/game-registry';
import { UserMergeService } from '../src/modules/users/user-merge.service';
import { XpService } from '../src/modules/game-engine/xp.service';
import { DEFAULT_GAME_CONFIG, type GameConfig } from '../src/modules/settings/settings.registry';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

/** A tiny quiz used only by these tests: the key is private, the score is the number of matches. */
const KEY = [2, 0, 1, 3];
const quiz: GameDefinition = {
  code: 'blitz',
  minDurationMs: 300,
  start: () => ({
    publicState: { questions: KEY.length },
    privateState: { key: KEY },
  }),
  score: ({ privateState, submission }) => {
    const answers = (submission as { answers?: number[] }).answers ?? [];
    const key = privateState.key as number[];
    const score = key.filter((k, i) => answers[i] === k).length;
    return { score, result: { correct: score, total: key.length } };
  },
};

describe('Game engine (TZ 4.8, 7.4, 13.2.5)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let engine: GameEngineService;
  let settings: SettingsService;
  let xp: XpService;
  let n = 0;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    engine = app.get(GameEngineService);
    settings = app.get(SettingsService);
    xp = app.get(XpService);
    app.get(GameRegistry).register(quiz);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
  });
  afterAll(() => app.close());

  const person = async () => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `ge${String(n).padStart(6, '0')}`, displayName: `P${n}` },
    });
  };
  const cfg = (over: Partial<GameConfig>): GameConfig => ({ ...DEFAULT_GAME_CONFIG, ...over });
  const later = (ms: number) => new Date(Date.now() + ms);
  const xpRows = (userId: string) => prisma.xpTransaction.count({ where: { userId } });

  it('start returns a token and public state, never the answer key', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz');
    expect(s.token).toMatch(/\./);
    expect(s.state).toEqual({ questions: 4 });
    expect(JSON.stringify(s)).not.toContain('key');
    const stored = await prisma.gameSession.findUniqueOrThrow({ where: { id: s.sessionId } });
    expect(stored.privateState).toEqual({ key: KEY });
  });

  it('the server scores, grants XP once and keeps the journal; the client cannot inflate anything', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz');
    const done = await engine.complete(
      user.id,
      s.sessionId,
      s.token,
      // Extra fields a cheater would add are ignored: only the answers count.
      { answers: [2, 0, 0, 0], score: 9999, xp: 5000 },
      later(5000),
    );
    expect(done).toMatchObject({
      score: 2,
      suspicious: false,
      xpGranted: 10,
      xpTotal: 10,
      level: 1,
    });
    expect(await xpRows(user.id)).toBe(1);
    const journal = await prisma.xpTransaction.findFirstOrThrow({ where: { userId: user.id } });
    expect(journal).toMatchObject({ amount: 10, idempotencyKey: `game:${s.sessionId}` });
  });

  it('completing twice - even in parallel - gives XP once and replays the same result', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz');
    const at = later(5000);
    const calls = await Promise.all(
      Array.from({ length: 8 }, () =>
        engine.complete(user.id, s.sessionId, s.token, { answers: KEY }, at),
      ),
    );
    expect(calls.filter((c) => !c.repeated)).toHaveLength(1);
    expect(new Set(calls.map((c) => c.score))).toEqual(new Set([4]));
    expect(new Set(calls.map((c) => c.xpGranted))).toEqual(new Set([10]));
    expect(await xpRows(user.id)).toBe(1);
    expect((await xp.summary(user.id)).xpTotal).toBe(10);
  });

  it('rejects forged, foreign and mismatched tokens', async () => {
    const [a, b] = [await person(), await person()];
    const s = await engine.start(a.id, 'blitz');
    const other = await engine.start(b.id, 'blitz');
    const run = (user: string, id: string, token: string) =>
      engine.complete(user, id, token, { answers: KEY }, later(5000));
    await expect(run(a.id, s.sessionId, `${s.token}x`)).rejects.toMatchObject({
      response: { code: 'SESSION_TOKEN_INVALID' },
    });
    await expect(run(b.id, s.sessionId, s.token)).rejects.toMatchObject({
      response: { code: 'SESSION_TOKEN_INVALID' },
    });
    await expect(run(a.id, s.sessionId, other.token)).rejects.toMatchObject({
      response: { code: 'SESSION_TOKEN_INVALID' },
    });
    expect(await xpRows(a.id)).toBe(0);
  });

  it('an expired session cannot be completed', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz');
    await expect(
      engine.complete(user.id, s.sessionId, s.token, { answers: KEY }, later(2 * 3_600_000)),
    ).rejects.toMatchObject({ response: { code: 'SESSION_EXPIRED' } });
    expect(
      (await prisma.gameSession.findUniqueOrThrow({ where: { id: s.sessionId } })).status,
    ).toBe('expired');
    expect(await xpRows(user.id)).toBe(0);
  });

  it('a play faster than a human is flagged: no XP, marked suspicious (TZ 7.4)', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'blitz');
    const done = await engine.complete(
      user.id,
      s.sessionId,
      s.token,
      { answers: KEY },
      new Date(Date.now() + 50),
    );
    expect(done).toMatchObject({ suspicious: true, xpGranted: 0, xpTotal: 0 });
    const stored = await prisma.gameSession.findUniqueOrThrow({ where: { id: s.sessionId } });
    expect(stored).toMatchObject({ suspicious: true, flags: ['too_fast'] });
    expect(await xpRows(user.id)).toBe(0);
  });

  it('respects the admin switch, the daily attempt limit and unknown games', async () => {
    const user = await person();
    await expect(engine.start(user.id, 'nope')).rejects.toMatchObject({
      response: { code: 'GAME_NOT_AVAILABLE' },
    });
    await expect(engine.start(user.id, 'duel')).rejects.toMatchObject({
      response: { code: 'GAME_NOT_AVAILABLE' },
    });

    await settings.setGame('blitz', cfg({ attemptLimit: 2 }));
    await engine.start(user.id, 'blitz');
    await engine.start(user.id, 'blitz');
    await expect(engine.start(user.id, 'blitz')).rejects.toMatchObject({
      response: { code: 'ATTEMPT_LIMIT' },
    });
    // Another user is not affected.
    await expect(engine.start((await person()).id, 'blitz')).resolves.toBeTruthy();

    await settings.setGame('blitz', cfg({ attemptLimit: 0, enabled: false }));
    await expect(engine.start(user.id, 'blitz')).rejects.toMatchObject({
      response: { code: 'GAME_DISABLED' },
    });
  });

  it('XP builds levels from the configured step; the journal cannot be edited', async () => {
    const user = await person();
    await settings.set('xp.level_base', 20);
    await settings.setGame('blitz', cfg({ xpReward: 25 }));
    for (let i = 0; i < 3; i += 1) {
      const s = await engine.start(user.id, 'blitz');
      await engine.complete(user.id, s.sessionId, s.token, { answers: KEY }, later(5000));
    }
    // 75 XP with a step of 20: level 3 starts at 60, level 4 at 120.
    expect(await xp.summary(user.id)).toMatchObject({
      xpTotal: 75,
      level: 3,
      levelStartXp: 60,
      nextLevelXp: 120,
    });
    await expect(prisma.$executeRaw`UPDATE xp_transactions SET amount = 9999`).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.$executeRaw`DELETE FROM xp_transactions`).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRaw`UPDATE user_levels SET xp_total = -1`).rejects.toThrow();
  });

  it('works end to end over HTTP for a guest and hides the key', async () => {
    const reg = await http()
      .post('/api/v1/auth/guest')
      .send({ name: 'Ali', acceptTerms: true, deviceId: crypto.randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    const auth = { Authorization: `Bearer ${reg.body.accessToken as string}` };
    const started = await http()
      .post('/api/v1/games/blitz/sessions')
      .set(auth)
      .send({})
      .expect(201);
    expect(JSON.stringify(started.body)).not.toContain('"key"');
    // Too soon after the start: flagged by the 300 ms rule, so wait it out.
    await new Promise((r) => setTimeout(r, 350));
    const done = await http()
      .post(`/api/v1/games/sessions/${started.body.sessionId as string}/complete`)
      .set(auth)
      .send({ token: started.body.token, submission: { answers: KEY, score: 100 } })
      .expect(200);
    expect(done.body).toMatchObject({ score: 4, xpGranted: 10, suspicious: false });
    const me = await http().get('/api/v1/me/xp').set(auth).expect(200);
    expect(me.body).toMatchObject({ xpTotal: 10, level: 1 });
    await http().post('/api/v1/games/blitz/sessions').send({}).expect(401);
  });

  it('a profile merge keeps the larger XP, rewrites no journal row and moves the play history', async () => {
    const [guest, tg] = [await person(), await person()];
    const play = async (userId: string, times: number) => {
      for (let i = 0; i < times; i += 1) {
        const s = await engine.start(userId, 'blitz');
        await engine.complete(userId, s.sessionId, s.token, { answers: KEY }, later(5000));
      }
    };
    await play(guest.id, 3); // 30 XP
    await play(tg.id, 1); // 10 XP
    await prisma.$transaction((tx) => app.get(UserMergeService).merge(tx, guest.id, tg.id));
    expect((await xp.summary(tg.id)).xpTotal).toBe(30);
    expect((await xp.summary(guest.id)).xpTotal).toBe(0);
    expect(await prisma.gameSession.count({ where: { userId: tg.id } })).toBe(4);
    // 3 + 1 plays, plus one zeroing row on the guest and one lift row on the target.
    expect(await prisma.xpTransaction.count()).toBe(6);
    const sum = await prisma.xpTransaction.aggregate({ _sum: { amount: true } });
    expect(sum._sum.amount).toBe(30);
  });
});
