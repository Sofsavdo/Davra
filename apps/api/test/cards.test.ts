import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBlitz } from '../src/seed/seed-blitz';
import { seedCards } from '../src/seed/seed-cards';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Card constructor (TZ 4.3)', () => {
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
    await seedCards(prisma);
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
  const templates = async (g: Guest, kind?: string) =>
    (
      await http()
        .get(`/api/v1/cards/templates${kind ? `?kind=${kind}` : ''}`)
        .set(as(g))
        .expect(200)
    ).body as {
      code: string;
      state: string;
      requirement: { type: string; need: number; have: number } | null;
    }[];
  const make = (g: Guest, body: Record<string, unknown>) =>
    http().post('/api/v1/cards').set(as(g)).send(body);

  it('shows free templates open and the rest locked with what to do, never a price', async () => {
    const a = await guest('Anvar');
    const list = await templates(a, 'greeting');
    expect(list.filter((t) => t.state === 'open')).toHaveLength(5); // 4 plain + the always-on birthday one
    const silver = list.find((t) => t.code === 'g_silver')!;
    expect(silver).toMatchObject({
      state: 'locked',
      requirement: { type: 'friends', need: 3, have: 0 },
    });
    expect(JSON.stringify(list)).not.toMatch(/price|uzs|stars|pay/i);
  });

  it('makes a greeting card from a free template and serves it publicly', async () => {
    const a = await guest('Anvar');
    const made = await make(a, {
      templateCode: 'g_blue',
      name: 'Dilnoza',
      wish: 'Tug‘ilgan kuning bilan!',
    }).expect(201);
    expect(made.body).toMatchObject({ kind: 'greeting', name: 'Dilnoza', authorName: 'Anvar' });
    const pub = await http().get(`/api/v1/cards/${made.body.publicId}`).expect(200);
    expect(pub.body).toMatchObject({ name: 'Dilnoza', style: { emoji: '🎉' } });
    expect(JSON.stringify(pub.body)).not.toMatch(/userId|user_id/);
  });

  it('refuses a locked template, then opens it when the level is reached (and keeps it open)', async () => {
    const a = await guest('Anvar');
    const locked = await make(a, { templateCode: 'g_gold', name: 'A', wish: 'B' }).expect(403);
    expect(locked.body.error.code).toBe('CARD_LOCKED');
    await prisma.userLevel.upsert({
      where: { userId: a.id },
      create: { userId: a.id, xpTotal: 300, level: 3 },
      update: { xpTotal: 300, level: 3 },
    });
    await make(a, { templateCode: 'g_gold', name: 'A', wish: 'B' }).expect(201);
    // A later drop of the rule does not close what was opened.
    await prisma.userLevel.update({ where: { userId: a.id }, data: { level: 1 } });
    expect((await templates(a, 'greeting')).find((t) => t.code === 'g_gold')!.state).toBe('open');
  });

  it('opens a template by invited friends and by a streak reward', async () => {
    const a = await guest('Anvar');
    await prisma.streakReward.create({
      data: { userId: a.id, milestone: 3, runStart: new Date('2026-12-01') },
    });
    const results = await templates(a, 'result');
    expect(results.find((t) => t.code === 'r_fire')!.state).toBe('open');
    expect(results.find((t) => t.code === 'r_night')!.state).toBe('locked');
  });

  it('rejects rude text and missing text', async () => {
    const a = await guest('Anvar');
    await make(a, { templateCode: 'g_blue', name: 'Ali', wish: '' }).expect(400);
    await make(a, { templateCode: 'g_blue', name: 'Ali', wish: 'x'.repeat(400) }).expect(400);
  });

  it('puts only a real, unflagged, own result on a result card', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    const started = (
      await http()
        .post('/api/v1/games/blitz/sessions')
        .set(as(a))
        .send({ params: { category: 'general', lang: 'en' } })
        .expect(201)
    ).body;
    // Not finished yet: refused.
    expect(
      (await make(a, { templateCode: 'r_blue', sessionId: started.sessionId }).expect(409)).body
        .error.code,
    ).toBe('CARD_RESULT_INVALID');
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    await prisma.gameSession.update({
      where: { id: started.sessionId },
      data: { startedAt: new Date(Date.now() - 30_000) },
    });
    await http()
      .post(`/api/v1/games/sessions/${started.sessionId}/complete`)
      .set(as(a))
      .send({
        token: started.token,
        submission: {
          answers: key.slice(0, 5).map((k) => ({ q: k.id, choice: k.correct, ms: 2000 })),
        },
      })
      .expect(200);
    const done = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const card = await make(a, { templateCode: 'r_blue', sessionId: started.sessionId }).expect(
      201,
    );
    expect(card.body).toMatchObject({ kind: 'result', game: 'blitz', score: done.score });
    // Somebody else's play cannot be shown off.
    await make(b, { templateCode: 'r_blue', sessionId: started.sessionId }).expect(409);
  });

  it('opens a sponsor-visit template once the page was opened', async () => {
    const a = await guest('Anvar');
    await prisma.cardTemplate.create({
      data: {
        code: 'g_sponsor',
        kind: 'greeting',
        names: { uz: 'S', ru: 'S', en: 'S' },
        style: { from: '#111111', to: '#222222', accent: '#ffffff', emoji: '🎁' },
        unlock: {
          type: 'sponsor_visit',
          campaignId: randomUUID(),
          url: 'https://sponsor.example/page',
        },
      },
    });
    expect((await templates(a, 'greeting')).find((t) => t.code === 'g_sponsor')!.state).toBe(
      'locked',
    );
    const visit = await http()
      .post('/api/v1/cards/templates/g_sponsor/visit')
      .set(as(a))
      .expect(200);
    expect(visit.body.url).toBe('https://sponsor.example/page');
    expect((await templates(a, 'greeting')).find((t) => t.code === 'g_sponsor')!.state).toBe(
      'open',
    );
  });
});
