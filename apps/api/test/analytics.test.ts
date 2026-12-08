import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AnalyticsReportService } from '../src/modules/analytics/analytics-report.service';
import { AnalyticsService } from '../src/modules/analytics/analytics.service';
import { GameEngineService } from '../src/modules/game-engine/game-engine.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

const DAY = 86_400_000;

describe('analytics (TZ 11)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let report: AnalyticsReportService;
  let analytics: AnalyticsService;
  let n = 0;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    report = app.get(AnalyticsReportService);
    analytics = app.get(AnalyticsService);
  });
  beforeEach(() => resetState(app));
  afterAll(() => app.close());

  const person = async (over: Record<string, unknown> = {}) => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `an${String(n).padStart(6, '0')}`, displayName: `A${n}`, ...over },
    });
  };
  const eventually = async <T>(fn: () => Promise<T | null | 0 | false>): Promise<T> => {
    for (let i = 0; i < 40; i += 1) {
      const v = await fn();
      if (v) return v as T;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('condition not met');
  };

  it('records signup, app_open and game events, and rejects unknown client events', async () => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({
        name: 'Anvar',
        acceptTerms: true,
        deviceId: randomUUID(),
        ageGroup: '18_plus',
        src: 'instagram',
      })
      .expect(200);
    const userId = res.body.user.id as string;
    const signup = await eventually(() =>
      prisma.analyticsEvent.findFirst({ where: { name: 'signup', userId } }),
    );
    expect(signup.src).toBe('instagram');

    await http()
      .post('/api/v1/analytics/events')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .send({ name: 'app_open' })
      .expect(204);
    await eventually(() =>
      prisma.analyticsEvent.findFirst({ where: { name: 'app_open', userId } }),
    );
    await http().post('/api/v1/analytics/events').send({ name: 'signup' }).expect(400);
    await http().post('/api/v1/analytics/events').send({ name: 'game_completed' }).expect(400);

    const engine = app.get(GameEngineService);
    await engine.start(userId, 'reaction', {});
    await eventually(() =>
      prisma.analyticsEvent.findFirst({ where: { name: 'game_started', userId } }),
    );
  });

  it('computes K-factor, D1 retention and game numbers from stored facts', async () => {
    const now = new Date();
    const referrer = await person();
    // Two users who joined through a link yesterday; one of them came back today.
    const a = await person({
      signupRefUserId: referrer.id,
      createdAt: new Date(now.getTime() - DAY),
    });
    const b = await person({
      signupRefUserId: referrer.id,
      createdAt: new Date(now.getTime() - DAY),
    });
    await prisma.analyticsEvent.createMany({
      data: [
        { name: 'app_open', userId: a.id, createdAt: new Date(now.getTime() - DAY) },
        { name: 'app_open', userId: b.id, createdAt: new Date(now.getTime() - DAY) },
        { name: 'app_open', userId: a.id, createdAt: now },
        { name: 'app_open', userId: referrer.id, createdAt: now },
      ],
    });
    await prisma.gameSession.createMany({
      data: [
        {
          userId: a.id,
          game: 'blitz',
          status: 'completed',
          score: 5,
          completedAt: now,
          durationMs: 40_000,
          expiresAt: now,
          privateState: {},
        },
        { userId: a.id, game: 'blitz', status: 'started', expiresAt: now, privateState: {} },
        {
          userId: b.id,
          game: 'blitz',
          status: 'completed',
          score: 3,
          completedAt: now,
          durationMs: 20_000,
          suspicious: true,
          expiresAt: now,
          privateState: {},
        },
      ],
    });
    const o = await report.overview(7, now);
    expect(o.kFactor.weekly).toEqual({ referredSignups: 2, activeUsers: 3, k: 0.667 });
    const d1 = o.retention.find((r) => r.day === 1)!;
    expect(d1.retained).toBe(1);
    expect(d1.eligible).toBeGreaterThanOrEqual(2);
    const blitz = o.games.find((g) => g.game === 'blitz')!;
    expect(blitz).toMatchObject({ started: 3, completed: 2, avgDurationMs: 30_000, suspicious: 1 });
    expect(o.northStar.activeCreators).toBe(0);
    expect(report.toRows(o)[0]).toEqual(['section', 'key', 'value', 'extra']);
  });

  it('creates future partitions without touching existing ones', async () => {
    // A random far year may already exist in a long-lived local database: walk to a free one.
    let year = 2040 + Math.floor(Math.random() * 50);
    let first = await analytics.ensurePartitions(new Date(Date.UTC(year, 0, 15)));
    for (let i = 0; i < 50 && first.created === 0; i++) {
      year = 2040 + ((year - 2040 + 1) % 50);
      first = await analytics.ensurePartitions(new Date(Date.UTC(year, 0, 15)));
    }
    expect(first.created).toBeGreaterThan(0);
    expect((await analytics.ensurePartitions(new Date(Date.UTC(year, 0, 15)))).created).toBe(0);
  });
});
