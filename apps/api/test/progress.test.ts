import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LeaguesService } from '../src/modules/leagues/leagues.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { StreaksService } from '../src/modules/streaks/streaks.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBlitz } from '../src/seed/seed-blitz';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Streaks and weekly leagues (TZ 2.3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  let streaks: StreaksService;
  let leagues: LeaguesService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
    streaks = app.get(StreaksService);
    leagues = app.get(LeaguesService);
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
  const progress = async (g: Guest) =>
    (await http().get('/api/v1/progress').set(as(g)).expect(200)).body;

  /** One BLITZ play; `ms` per answer decides whether it is believable or flagged as too fast. */
  const playBlitz = async (g: Guest, ms: number) => {
    const started = (
      await http()
        .post('/api/v1/games/blitz/sessions')
        .set(as(g))
        .send({ params: { category: 'general', lang: 'en' } })
        .expect(201)
    ).body;
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    await prisma.gameSession.update({
      where: { id: started.sessionId },
      data: { startedAt: new Date(Date.now() - 30_000) },
    });
    return http()
      .post(`/api/v1/games/sessions/${started.sessionId}/complete`)
      .set(as(g))
      .send({
        token: started.token,
        submission: { answers: key.slice(0, 5).map((k) => ({ q: k.id, choice: k.correct, ms })) },
      })
      .expect(200);
  };

  it('a real play starts the streak and puts the player in a league group', async () => {
    const a = await guest('Anvar');
    expect((await progress(a)).streak.current).toBe(0);
    await playBlitz(a, 2000);
    const p = await progress(a);
    expect(p.streak).toMatchObject({ current: 1, best: 1, playedToday: true, nextMilestone: 3 });
    expect(p.league).toMatchObject({ joined: true, tier: 1, groupSize: 1 });
    expect(p.league.me).toMatchObject({ rank: 1 });
    expect(p.league.standings[0]).toMatchObject({ name: 'Anvar', isMe: true });
    expect(JSON.stringify(p.league)).not.toMatch(/user_id|userId/);
  });

  it('a flagged (too fast) play counts neither for the streak nor the league', async () => {
    const a = await guest('Anvar');
    const done = await playBlitz(a, 50);
    expect(done.body.suspicious).toBe(true);
    const p = await progress(a);
    expect(p.streak.current).toBe(0);
    expect(p.league.joined).toBe(false);
  });

  it('awards each milestone once and keeps the run alive with one weekly freeze', async () => {
    const a = await guest('Anvar');
    expect(await streaks.count(a.id, '2026-12-07')).toEqual([]);
    expect(await streaks.count(a.id, '2026-12-08')).toEqual([]);
    expect(await streaks.count(a.id, '2026-12-09')).toEqual([3]);
    expect(await streaks.count(a.id, '2026-12-09')).toEqual([]); // same day: nothing
    // 12-10 missed, 12-11 saved by the freeze, the run goes on.
    await streaks.count(a.id, '2026-12-11');
    expect((await prisma.streak.findUniqueOrThrow({ where: { userId: a.id } })).current).toBe(4);
    // A second gap in the same week breaks it.
    await streaks.count(a.id, '2026-12-13');
    expect((await prisma.streak.findUniqueOrThrow({ where: { userId: a.id } })).current).toBe(1);
    expect(await prisma.streakReward.count({ where: { userId: a.id } })).toBe(1);
  });

  it('fills groups of 30, then closes the week: the top 5 move up, the rest stay', async () => {
    const week = '2026-11-30';
    const players: Guest[] = [];
    for (let i = 0; i < 32; i += 1) players.push(await guest(`P${i}`));
    for (const [i, g] of players.entries()) {
      await leagues.ensureMember(g.id, week);
      await prisma.xpTransaction.create({
        data: {
          userId: g.id,
          amount: 10 + i,
          reason: 'game_completed',
          sourceType: 'game_session',
          sourceId: `t${i}`,
          idempotencyKey: `test:${i}`,
          createdAt: new Date('2026-12-02T10:00:00Z'),
        },
      });
    }
    const groups = await prisma.leagueMember.groupBy({
      by: ['groupNo'],
      where: { week: new Date(`${week}T00:00:00Z`) },
      _count: true,
    });
    expect(groups.map((g) => g._count).sort()).toEqual([2, 30]);

    expect(await leagues.closeFinishedWeeks(new Date('2026-12-08T10:00:00Z'))).toBe(1);
    expect(await leagues.closeFinishedWeeks(new Date('2026-12-08T10:00:00Z'))).toBe(0);
    const results = await prisma.leagueResult.findMany({
      orderBy: [{ groupNo: 'asc' }, { rank: 'asc' }],
    });
    expect(results).toHaveLength(32);
    const promoted = results.filter((r) => r.promoted);
    // 30-person group: 5 up; the 2-person group: 1 up.
    expect(promoted).toHaveLength(6);
    const tiers = await prisma.userLeague.findMany();
    expect(tiers.filter((t) => t.tier === 2)).toHaveLength(6);
    expect(await prisma.userLeague.count()).toBe(32);

    // The next week the winners play among the higher tier.
    const winner = players[players.length - 1]!;
    await leagues.ensureMember(winner.id, '2026-12-07');
    expect(
      (
        await prisma.leagueMember.findFirstOrThrow({
          where: { userId: winner.id, week: new Date('2026-12-07T00:00:00Z') },
        })
      ).tier,
    ).toBe(2);
    const view = await leagues.view(winner.id, new Date('2026-12-09T10:00:00Z'));
    expect(view).toMatchObject({ tier: 2, last: { rank: 1, promoted: true } });
  });

  it('reminds only runs of 3+ days that were not continued today', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    for (const d of ['2026-12-05', '2026-12-06', '2026-12-07']) await streaks.count(a.id, d);
    for (const d of ['2026-12-06', '2026-12-07']) await streaks.count(b.id, d);
    expect(await streaks.remindBurning(new Date('2026-12-08T14:00:00Z'))).toBe(1);
  });
  it('counts people who solved my test as friends', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    const q = await prisma.quiz.create({
      data: {
        publicId: `q${randomUUID().slice(0, 8)}`,
        authorId: a.id,
        lang: 'uz',
        questionCount: 10,
      },
    });
    await prisma.quizAnswer.create({ data: { quizId: q.id, userId: b.id, choices: [], score: 0 } });
    expect((await progress(a)).invited).toBe(1);
    expect((await progress(b)).invited).toBe(1);
  });
  it('shows rank, invited count and one XP ranking for all, region and friends', async () => {
    const a = await guest('Anvar');
    const b = await guest('Bobur');
    const c = await guest('Dilnoza');
    await prisma.userLevel.upsert({
      where: { userId: a.id },
      create: { userId: a.id, xpTotal: 1200 },
      update: { xpTotal: 1200 },
    });
    await prisma.userLevel.upsert({
      where: { userId: b.id },
      create: { userId: b.id, xpTotal: 300 },
      update: { xpTotal: 300 },
    });
    await prisma.userLevel.upsert({
      where: { userId: c.id },
      create: { userId: c.id, xpTotal: 50 },
      update: { xpTotal: 50 },
    });
    await prisma.user.update({ where: { id: b.id }, data: { signupRefUserId: a.id } });

    const pa = await progress(a);
    expect(pa.xp.rank).toMatchObject({ code: 'silver', nextCode: 'gold', nextXp: 5000 });
    expect(pa.invited).toBe(1);

    const all = (await http().get('/api/v1/progress/ranking').set(as(b)).expect(200)).body;
    expect(all.top.map((r: { name: string }) => r.name)).toEqual(['Anvar', 'Bobur', 'Dilnoza']);
    expect(all.me).toEqual({ rank: 2, xp: 300 });

    const friends = (
      await http().get('/api/v1/progress/ranking?scope=friends').set(as(b)).expect(200)
    ).body;
    expect(friends.top.map((r: { name: string }) => r.name)).toEqual(['Anvar', 'Bobur']);

    const noRegion = (
      await http().get('/api/v1/progress/ranking?scope=region').set(as(b)).expect(200)
    ).body;
    expect(noRegion.needRegion).toBe(true);

    await http().patch('/api/v1/me').set(as(a)).send({ regionCode: 'TK' }).expect(200);
    await http().patch('/api/v1/me').set(as(b)).send({ regionCode: 'TK' }).expect(200);
    const region = (
      await http().get('/api/v1/progress/ranking?scope=region').set(as(b)).expect(200)
    ).body;
    expect(region.top.map((r: { name: string }) => r.name)).toEqual(['Anvar', 'Bobur']);
    expect(region.me.rank).toBe(2);
  });
});
