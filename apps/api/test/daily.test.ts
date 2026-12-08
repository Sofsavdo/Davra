import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBlitz } from '../src/seed/seed-blitz';
import { seedWordTop } from '../src/seed/seed-word-top';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Daily challenge (TZ 2.3)', () => {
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
    await seedWordTop(prisma);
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
  const today = (g: Guest, lang = 'en') =>
    http().get(`/api/v1/daily?lang=${lang}`).set(as(g)).expect(200);
  const play = (g: Guest, game: string, lang = 'en') =>
    http().post(`/api/v1/daily/${game}/play`).set(as(g)).send({ lang });

  const finishBlitz = async (g: Guest, started: { sessionId: string; token: string }) => {
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    const answers = key.map((k) => ({ q: k.id, choice: k.correct, ms: 2000 }));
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

  it('deals the same five questions to everybody and never leaks the key', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    const first = await today(a);
    expect(first.body.parts.map((p: { game: string }) => p.game)).toContain('blitz');
    expect(JSON.stringify(first.body)).not.toMatch(/spec|correct|key|questionIds/i);

    const sa = (await play(a, 'blitz').expect(200)).body.session;
    const sb = (await play(b, 'blitz').expect(200)).body.session;
    expect(sa.state.questions).toHaveLength(5);
    expect(sb.state.questions.map((q: { id: string }) => q.id)).toEqual(
      sa.state.questions.map((q: { id: string }) => q.id),
    );
    expect(await prisma.dailyChallenge.count()).toBe(1);
  });

  it('allows one attempt per part and ranks finished plays', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    const sa = (await play(a, 'blitz').expect(200)).body.session;
    expect((await play(a, 'blitz').expect(409)).body.error.code).toBe('ALREADY_PLAYED');
    expect(
      (await today(a)).body.parts.find((p: { game: string }) => p.game === 'blitz'),
    ).toMatchObject({
      status: 'playing',
    });
    await finishBlitz(a, sa);
    const sb = (await play(b, 'blitz').expect(200)).body.session;
    await finishBlitz(b, sb);

    const view = (await today(a)).body;
    expect(view.parts.find((p: { game: string }) => p.game === 'blitz').status).toBe('done');
    expect(view.leaderboard).toHaveLength(2);
    expect(view.me.rank).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(view.leaderboard)).not.toMatch(/user_id|userId/);
  });

  it('falls back to translation when a language has no letters dictionary', async () => {
    const a = await guest('Anvar');
    await prisma.wordBank.deleteMany({ where: { lang: 'uz' } });
    const view = (await today(a, 'uz')).body;
    expect(view.parts.map((p: { game: string }) => p.game)).toContain('word_top');
    const challenge = await prisma.dailyChallenge.findFirstOrThrow({ where: { lang: 'uz' } });
    const wordTop = (challenge.items as { word_top: { params: { mode: string } } }).word_top;
    expect(wordTop.params.mode).toBe('translate');
  });

  it('deals an empty day again once content exists instead of staying "not ready" all day', async () => {
    const a = await guest('Anvar');
    await prisma.blitzQuestion.deleteMany({});
    await prisma.wordBank.deleteMany({});
    await prisma.wordPair.deleteMany({});
    expect((await today(a)).body.parts).toEqual([]);
    await seedBlitz(prisma);
    await seedWordTop(prisma);
    const parts = (await today(a)).body.parts.map((p: { game: string }) => p.game);
    expect(parts).toEqual(expect.arrayContaining(['blitz', 'word_top']));
  });

  it('rejects unknown languages and games', async () => {
    const a = await guest('Anvar');
    await http().get('/api/v1/daily?lang=xx').set(as(a)).expect(400);
    await play(a, 'nope').expect(400);
  });
});
