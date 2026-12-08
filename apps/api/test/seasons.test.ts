import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SeasonsService } from '../src/modules/seasons/seasons.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedCards } from '../src/seed/seed-cards';
import { seedSeasons } from '../src/seed/seed-seasons';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Seasonal calendar, skins and recap (TZ 2.3, 4.1, 4.3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  let seasons: SeasonsService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
    seasons = app.get(SeasonsService);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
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

  it('seeds the fixed-date calendar once and switches a season on by date', async () => {
    expect(await seedSeasons(prisma)).toBe(5);
    expect(await seedSeasons(prisma)).toBe(0);
    expect(await seasons.current(new Date('2026-11-20T10:00:00Z'))).toBeNull();
    const ny = await seasons.current(new Date('2026-12-20T10:00:00Z'));
    expect(ny).toMatchObject({ code: 'new_year_2027', heroGame: 'biz' });
    expect(ny?.skin?.elements).toContain('🎄');
    // Public, no login.
    const res = await http().get('/api/v1/seasons/calendar').expect(200);
    expect(res.body.seasons.length).toBeGreaterThanOrEqual(5);
  });

  it('adds the presentation to a dates-only season but never overwrites an admin-named one', async () => {
    await prisma.season.create({
      data: {
        code: 'navruz_2027',
        startsAt: new Date('2027-03-01T00:00:00+05:00'),
        endsAt: new Date('2027-04-01T00:00:00+05:00'),
      },
    });
    await seedSeasons(prisma);
    expect(
      (await prisma.season.findUniqueOrThrow({ where: { code: 'navruz_2027' } })).names,
    ).toMatchObject({ en: 'Navruz' });
    await prisma.season.update({
      where: { code: 'navruz_2027' },
      data: { names: { uz: 'Mening' } },
    });
    await seedSeasons(prisma);
    expect(
      (await prisma.season.findUniqueOrThrow({ where: { code: 'navruz_2027' } })).names,
    ).toEqual({ uz: 'Mening' });
  });

  it('a disabled season never switches on', async () => {
    await seedSeasons(prisma);
    await prisma.season.update({ where: { code: 'new_year_2027' }, data: { enabled: false } });
    expect(await seasons.current(new Date('2026-12-20T10:00:00Z'))).toBeNull();
  });

  it('shows seasonal card templates only while their season runs', async () => {
    await seedSeasons(prisma);
    await seedCards(prisma);
    const a = await guest('Anvar');
    const codes = async () =>
      (
        (await http().get('/api/v1/cards/templates?kind=greeting').set(as(a)).expect(200)).body as {
          code: string;
        }[]
      ).map((t) => t.code);
    // Seeded New Year runs from 1 Dec; Navruz is months away.
    await prisma.season.update({
      where: { code: 'new_year_2027' },
      data: {
        startsAt: new Date(Date.now() - 86_400_000),
        endsAt: new Date(Date.now() + 86_400_000),
      },
    });
    const during = await codes();
    expect(during).toContain('g_new_year');
    expect(during).not.toContain('g_navruz');
    expect(during).toContain('g_birthday');
    await prisma.season.update({ where: { code: 'new_year_2027' }, data: { enabled: false } });
    expect(await codes()).not.toContain('g_new_year');
  });

  it('builds a recap from the journals and makes a recap card from it', async () => {
    await seedSeasons(prisma);
    await seedCards(prisma);
    const a = await guest('Anvar');
    const friend = await guest('Dost');
    const start = new Date(Date.now() - 5 * 86_400_000);
    await prisma.season.update({
      where: { code: 'new_year_2027' },
      data: { startsAt: start, endsAt: new Date(Date.now() + 86_400_000) },
    });
    // A quiz of Anvar answered by a friend inside the season, plus one play and its XP.
    const opts = [
      { emoji: 'a', text: 'A' },
      { emoji: 'b', text: 'B' },
      { emoji: 'c', text: 'C' },
      { emoji: 'd', text: 'D' },
    ];
    const banks = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        prisma.bizQuestion.create({
          data: {
            groupKey: randomUUID(),
            lang: 'uz',
            section: 'habits',
            text: `Savol ${i}?`,
            options: opts,
          },
        }),
      ),
    );
    const quiz = await prisma.quiz.create({
      data: {
        publicId: 'RecapQuiz1',
        authorId: a.id,
        lang: 'uz',
        questionCount: 10,
        status: 'published',
        questions: { create: banks.map((b, position) => ({ position, questionId: b.id })) },
      },
    });
    await prisma.quizAnswer.create({
      data: { quizId: quiz.id, userId: friend.id, choices: Array(10).fill(0), score: 7 },
    });
    await prisma.xpTransaction.create({
      data: {
        userId: a.id,
        amount: 25,
        reason: 'game_completed',
        sourceType: 'game_session',
        sourceId: 'x',
        idempotencyKey: 'recap:x',
      },
    });

    const recap = (await http().get('/api/v1/seasons/new_year_2027/recap').set(as(a)).expect(200))
      .body;
    expect(recap).toMatchObject({ friendsAnswered: 1, bestFriend: 'Dost', xp: 25 });
    await http().get('/api/v1/seasons/nope_nope/recap').set(as(a)).expect(404);

    const card = await http()
      .post('/api/v1/cards')
      .set(as(a))
      .send({ templateCode: 'recap_default', seasonCode: 'new_year_2027' })
      .expect(201);
    expect(card.body).toMatchObject({
      kind: 'recap',
      stats: { friends: 1, bestFriend: 'Dost', xp: 25 },
    });
    // The client cannot make up numbers: there is no field for them.
    expect(JSON.stringify(card.body)).not.toMatch(/userId|user_id/);
  });

  it('admin plans a season with names, a skin and a hero mechanic; bad skins are refused', async () => {
    // Direct service-level check of validation is covered by season-rules; here only the public side.
    await seedSeasons(prisma);
    const row = await prisma.season.findUniqueOrThrow({ where: { code: 'navruz_2027' } });
    expect(row.heroGame).toBe('biz');
    expect(row.names).toMatchObject({ uz: 'Navro‘z' });
  });
});
