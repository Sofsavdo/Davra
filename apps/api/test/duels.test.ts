import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBlitz } from '../src/seed/seed-blitz';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Async duel and rematch (TZ 2.1, 4.4)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
    await seedBlitz(prisma);
  });
  afterAll(() => app.close());

  const guest = async (name: string): Promise<Guest> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken };
  };
  const as = (g: Guest) => ({ Authorization: `Bearer ${g.token}` });
  const create = (g: Guest) =>
    http()
      .post('/api/v1/duels')
      .set(as(g))
      .send({ game: 'blitz', params: { category: 'general', lang: 'en' } });
  const play = (g: Guest, id: string) => http().post(`/api/v1/duels/${id}/play`).set(as(g));
  const view = (g: Guest | null, id: string) => {
    const r = http().get(`/api/v1/duels/${id}`);
    return g ? r.set(as(g)) : r;
  };

  /** Answers the first `n` questions correctly (the key is read from the stored session). */
  const finish = async (g: Guest, started: { sessionId: string; token: string }, n: number) => {
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    const answers = key.slice(0, n).map((k) => ({ q: k.id, choice: k.correct, ms: 2000 }));
    // The engine needs a believable elapsed time: backdate the start.
    await prisma.gameSession.update({
      where: { id: started.sessionId },
      data: { startedAt: new Date(Date.now() - 30_000) },
    });
    return http()
      .post(`/api/v1/games/sessions/${started.sessionId}/complete`)
      .set(as(g))
      .send({ token: started.token, submission: { answers } })
      .expect(200);
  };

  it('plays the same questions for both, names a winner and offers a rematch', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    const c = await guest('Sardor');
    const made = await create(a).expect(201);
    const id = made.body.publicId as string;
    expect(JSON.stringify(made.body)).not.toMatch(/spec|correct|key/i);

    // Nobody but the creator can start before the creator has played.
    expect((await view(null, id).expect(200)).body).toMatchObject({
      state: 'waiting_for_creator',
      canPlay: false,
      role: 'visitor',
    });
    expect((await play(b, id).expect(409)).body.error.code).toBe('DUEL_NOT_READY');

    const first = (await play(a, id).expect(200)).body.session;
    await play(a, id).expect(409); // one attempt per person
    await finish(a, first, 8);
    expect((await view(b, id).expect(200)).body).toMatchObject({ state: 'open', canPlay: true });

    const second = (await play(b, id).expect(200)).body.session;
    const ids = (s: { state: { questions: { id: string }[] } }) =>
      s.state.questions.map((q) => q.id);
    expect(ids(second)).toEqual(ids(first));
    expect((await play(c, id).expect(409)).body.error.code).toBe('DUEL_TAKEN');
    expect((await view(a, id).expect(200)).body.state).toBe('in_progress');

    await finish(b, second, 4);
    const forA = (await view(a, id).expect(200)).body;
    const forB = (await view(b, id).expect(200)).body;
    expect(forA).toMatchObject({ state: 'finished', role: 'creator' });
    expect(forA.result).toMatchObject({ winner: 'me', them: { name: 'Bobur' } });
    expect(forB.result).toMatchObject({ winner: 'them', them: { name: 'Anvar' } });
    expect(forA.result.me.score).toBeGreaterThan(forA.result.them.score);
    // A stranger sees that the duel is taken, never the scores.
    expect((await view(c, id).expect(200)).body).toMatchObject({ state: 'taken', result: null });

    // The creator was told that the duel finished.
    const told = await prisma.notification.findMany({
      where: { userId: a.id, kind: 'duel_result' },
    });
    expect(told).toHaveLength(1);

    // Rematch: only a participant, only once finished, new questions, invitation for the other side.
    await http().post(`/api/v1/duels/${id}/rematch`).set(as(c)).expect(409);
    const again = (await http().post(`/api/v1/duels/${id}/rematch`).set(as(b)).expect(201)).body;
    expect(again).toMatchObject({ role: 'creator', rematchOf: expect.any(String) });
    expect(await prisma.notification.count({ where: { userId: a.id, kind: 'duel_rematch' } })).toBe(
      1,
    );
    await finish(b, (await play(b, again.publicId).expect(200)).body.session, 3);
    expect((await play(c, again.publicId).expect(403)).body.error.code).toBe('DUEL_PRIVATE');
    expect((await view(a, again.publicId).expect(200)).body.canPlay).toBe(true);
  });

  it('a flagged play voids the duel instead of crowning anyone', async () => {
    const a = await guest('Aziza');
    const b = await guest('Barno');
    const id = (await create(a).expect(201)).body.publicId as string;
    await finish(a, (await play(a, id).expect(200)).body.session, 5);
    const started = (await play(b, id).expect(200)).body.session;
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    await prisma.gameSession.update({
      where: { id: started.sessionId },
      data: { startedAt: new Date(Date.now() - 30_000) },
    });
    await http()
      .post(`/api/v1/games/sessions/${started.sessionId}/complete`)
      .set(as(b))
      .send({
        token: started.token,
        submission: {
          answers: key.slice(0, 10).map((k) => ({ q: k.id, choice: k.correct, ms: 50 })),
        },
      })
      .expect(200);
    expect((await view(a, id).expect(200)).body.result.winner).toBe('void');
  });

  it('keeps a rematch private to the two players and respects the game switch', async () => {
    const a = await guest('Alisher');
    const b = await guest('Behruz');
    const c = await guest('Chingiz');
    const id = (await create(a).expect(201)).body.publicId as string;
    await finish(a, (await play(a, id).expect(200)).body.session, 5);
    await finish(b, (await play(b, id).expect(200)).body.session, 2);
    const again = (await http().post(`/api/v1/duels/${id}/rematch`).set(as(a)).expect(201)).body;
    await finish(a, (await play(a, again.publicId).expect(200)).body.session, 3);
    expect((await play(c, again.publicId).expect(403)).body.error.code).toBe('DUEL_PRIVATE');

    await settings.setGame('duel', {
      enabled: false,
      xpReward: 10,
      attemptLimit: 0,
      durationSec: 0,
    });
    settings.invalidate();
    expect((await create(a).expect(403)).body.error.code).toBe('GAME_DISABLED');
  });

  it('refuses games without duels and unknown duels', async () => {
    const a = await guest('Aziz');
    await http().post('/api/v1/duels').set(as(a)).send({ game: 'biz', params: {} }).expect(400);
    await view(null, 'Zz9Zz9Zz9Z').expect(404);
  });

  it('turns a finished IQ test into a duel without a second sitting and shows the score to beat', async () => {
    const a = await guest('Aziza');
    const b = await guest('Bobur');
    const started = await http()
      .post('/api/v1/games/iq/sessions')
      .set(as(a))
      .send({ params: {} })
      .expect(201);
    await prisma.gameSession.update({
      where: { id: started.body.sessionId },
      data: { startedAt: new Date(Date.now() - 600_000) },
    });
    const done = await http()
      .post(`/api/v1/games/sessions/${started.body.sessionId}/complete`)
      .set(as(a))
      .send({
        token: started.body.token,
        submission: { answers: Array<number>(25).fill(0), times: Array<number>(25).fill(6000) },
      })
      .expect(200);
    expect(done.body.suspicious).toBe(false);

    const made = await http()
      .post('/api/v1/duels/from-session')
      .set(as(a))
      .send({ sessionId: started.body.sessionId })
      .expect(201);
    expect(made.body.creatorScore).toBe(done.body.score);
    expect(made.body.canPlay).toBe(false);
    // Asking again returns the same duel.
    const again = await http()
      .post('/api/v1/duels/from-session')
      .set(as(a))
      .send({ sessionId: started.body.sessionId })
      .expect(201);
    expect(again.body.publicId).toBe(made.body.publicId);

    const seen = await view(b, made.body.publicId).expect(200);
    expect(seen.body.creatorScore).toBe(done.body.score);
    expect(seen.body.canPlay).toBe(true);
    await play(b, made.body.publicId).expect(200);
    // The friends rating holds the duel's creator for the opponent (they are tied by the duel).
    const friends = await http().get('/api/v1/iq/rating?scope=friends').set(as(b)).expect(200);
    expect(friends.body.scope).toBe('friends');
    expect(friends.body.top.map((r: { name: string }) => r.name)).toEqual(['Aziza']);
    const lone = await guest('Yolg‘iz');
    const none = await http().get('/api/v1/iq/rating?scope=friends').set(as(lone)).expect(200);
    expect(none.body.players).toBe(0);
    // Someone else's test cannot be turned into a duel.
    await http()
      .post('/api/v1/duels/from-session')
      .set(as(b))
      .send({ sessionId: started.body.sessionId })
      .expect(400);
  });

  it('makes a BLITZ duel from a finished round with the same settings', async () => {
    const a = await guest('Alisher');
    const b = await guest('Bekzod');
    const params = { category: 'general', lang: 'en' };
    const started = await http()
      .post('/api/v1/games/blitz/sessions')
      .set(as(a))
      .send({ params })
      .expect(201);
    const done = await finish(a, started.body, 8);
    expect(done.body.suspicious).toBe(false);
    const made = await http()
      .post('/api/v1/duels/from-session')
      .set(as(a))
      .send({ sessionId: started.body.sessionId, params })
      .expect(201);
    expect(made.body.game).toBe('blitz');
    expect(made.body.params).toMatchObject(params);
    expect(made.body.creatorScore).toBe(done.body.score);
    const friend = await play(b, made.body.publicId).expect(200);
    // The friend gets exactly the creator's questions.
    const first = await prisma.gameSession.findUniqueOrThrow({
      where: { id: started.body.sessionId },
    });
    const second = await prisma.gameSession.findUniqueOrThrow({
      where: { id: friend.body.session.sessionId },
    });
    const ids = (s: { privateState: unknown }) =>
      (s.privateState as { key: { id: string }[] }).key.map((k) => k.id);
    expect(ids(second)).toEqual(ids(first));
  });
});
