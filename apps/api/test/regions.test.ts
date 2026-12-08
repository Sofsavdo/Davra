import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { type Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RegionsService } from '../src/modules/regions/regions.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedBlitz } from '../src/seed/seed-blitz';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Regions contest (TZ 2.1)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  let regions: RegionsService;
  let redis: Redis;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
    regions = app.get(RegionsService);
    redis = app.get<Redis>(REDIS);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
    const keys = await redis.keys('regions:*');
    if (keys.length > 0) await redis.del(...keys);
    await seedBlitz(prisma);
  });
  afterAll(() => app.close());

  const guest = async (name: string, regionCode?: string): Promise<Guest> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    const g = { id: res.body.user.id as string, token: res.body.accessToken as string };
    if (regionCode) {
      await http()
        .patch('/api/v1/me')
        .set({ Authorization: `Bearer ${g.token}` })
        .send({ regionCode })
        .expect(200);
    }
    return g;
  };
  const board = async (g?: Guest) => {
    const r = http().get('/api/v1/regions');
    return (g ? r.set({ Authorization: `Bearer ${g.token}` }) : r).expect(200);
  };
  const now = new Date('2026-12-08T10:00:00Z');

  it('lists all 15 regions publicly and ranks by points', async () => {
    const a = await guest('Anvar', 'SA');
    const b = await guest('Bobur', 'TK');
    await regions.award(a.id, 30, 'test', 'a1', now);
    await regions.award(b.id, 50, 'test', 'b1', now);
    await regions.award(b.id, 10, 'test', 'b2', now);

    const res = (await board()).body;
    expect(res.board).toHaveLength(15);
    expect(res.board.slice(0, 2)).toMatchObject([
      { region: 'TK', points: 60, players: 1, rank: 1 },
      { region: 'SA', points: 30, players: 1, rank: 2 },
    ]);
    expect(JSON.stringify(res)).not.toMatch(/user_id|userId|Anvar|Bobur/);
    expect((await board(a)).body.mine).toMatchObject({ region: 'SA' });
  });

  it('counts a source once, ignores people without a region, and caps a person per day', async () => {
    const a = await guest('Anvar', 'SA');
    const none = await guest('Nomsiz');
    expect(await regions.award(a.id, 20, 'test', 'same', now)).toBe(20);
    expect(await regions.award(a.id, 20, 'test', 'same', now)).toBe(0);
    expect(await regions.award(none.id, 20, 'test', 'x', now)).toBe(0);
    // Cap 200 a day: 20 used, so only 180 more fit.
    expect(await regions.award(a.id, 500, 'test', 'big', now)).toBe(180);
    expect(await regions.award(a.id, 5, 'test', 'more', now)).toBe(0);
    expect(await prisma.regionPoint.count()).toBe(2);
  });

  it('rebuilds the live ranking from the journal when Redis is empty', async () => {
    const a = await guest('Anvar', 'BU');
    await regions.award(a.id, 40, 'test', 'k1', now);
    // Warm the live set, lose it, and read again: the journal is the truth.
    await board();
    await redis.del(...(await redis.keys('regions:*')));
    const res = (await board()).body;
    expect(res.board[0]).toMatchObject({ region: 'BU', points: 40, players: 1 });
  });

  it('a finished play and a created quiz light the region; the journal is append-only', async () => {
    const a = await guest('Anvar', 'FA');
    const started = (
      await http()
        .post('/api/v1/games/blitz/sessions')
        .set({ Authorization: `Bearer ${a.token}` })
        .send({ params: { category: 'general', lang: 'en' } })
        .expect(201)
    ).body;
    const s = await prisma.gameSession.findUniqueOrThrow({ where: { id: started.sessionId } });
    const key = (s.privateState as { key: { id: string; correct: number }[] }).key;
    await prisma.gameSession.update({
      where: { id: started.sessionId },
      data: { startedAt: new Date(Date.now() - 30_000) },
    });
    await http()
      .post(`/api/v1/games/sessions/${started.sessionId}/complete`)
      .set({ Authorization: `Bearer ${a.token}` })
      .send({
        token: started.token,
        submission: {
          answers: key.slice(0, 5).map((k) => ({ q: k.id, choice: k.correct, ms: 2000 })),
        },
      })
      .expect(200);
    const points = await prisma.regionPoint.findFirstOrThrow({ where: { userId: a.id } });
    expect(points).toMatchObject({ region: 'FA', sourceType: 'game_session' });
    await expect(
      prisma.$executeRaw`UPDATE region_points SET points = 999 WHERE id = ${points.id}::uuid`,
    ).rejects.toThrow();
  });

  it('closes a finished season once and announces its winner', async () => {
    const a = await guest('Anvar', 'SA');
    const b = await guest('Bobur', 'TK');
    await regions.award(a.id, 90, 'test', 'n1', new Date('2026-11-20T10:00:00Z'));
    await regions.award(b.id, 40, 'test', 'n2', new Date('2026-11-21T10:00:00Z'));
    expect(await regions.closeFinishedSeasons(now)).toBe(1);
    expect(await regions.closeFinishedSeasons(now)).toBe(0);
    expect(await prisma.regionSeasonResult.count()).toBe(15);
    const res = await regions.view(undefined, now);
    expect(res.lastWinner).toEqual({ season: '2026-11', region: 'SA', points: 90 });
    expect(res.season).toBe('2026-12');
  });
});
