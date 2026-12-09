import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GateService } from '../src/modules/gate/gate.service';
import { hashPassword } from '../src/modules/admin/password';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { closedPeriodKeys, periodRange } from '../src/modules/recommendations/rec-periods';
import { RecommendationsService } from '../src/modules/recommendations/recommendations.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

describe('Prize recommendations (Q109)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  let rec: RecommendationsService;
  let settings: SettingsService;
  let prizes: PrizesService;
  let gate: GateService;
  const http = () => request(app.getHttpServer());
  const now = new Date();
  const dayKey = closedPeriodKeys('day', now, 1)[0]!;
  const inDay = (hours = 2) =>
    new Date(periodRange('day', dayKey).start.getTime() + hours * 3600_000);
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    rec = app.get(RecommendationsService);
    settings = app.get(SettingsService);
    prizes = app.get(PrizesService);
    gate = app.get(GateService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
    vi.restoreAllMocks();
    vi.spyOn(app.get(NotificationsService), 'notify').mockResolvedValue('queued');
    vi.spyOn(gate, 'membership').mockResolvedValue('member');
    await settings.set('rec.day_vip', 1);
    await settings.set('rec.day_premium', 1);
    await settings.set('rec.day_starter', 1);
  });
  afterAll(() => app.close());

  const person = async (name: string, over: Record<string, unknown> = {}) => {
    n += 1;
    return prisma.user.create({
      data: {
        publicId: `rc${String(n).padStart(6, '0')}`,
        displayName: name,
        isTelegramVerified: true,
        telegramIdentity: { create: { telegramId: BigInt(1000 + n) } },
        ...over,
      },
    });
  };
  const xp = (userId: string, amount: number, at: Date, key = `k${n++}`) =>
    prisma.xpTransaction.create({
      data: {
        userId,
        amount,
        reason: 'game_completed',
        sourceType: 'game',
        sourceId: key,
        idempotencyKey: key,
        createdAt: at,
      },
    });
  const friend = (inviterId: string) =>
    person(`friend${n}`, { signupRefUserId: inviterId, createdAt: inUser() });
  const inUser = () => inDay(3);

  const gateCampaign = async () => {
    const s = await prisma.sponsor.create({
      data: {
        name: 'Sellzen',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
    return prisma.campaign.create({
      data: {
        sponsorId: s.id,
        format: 'channel_gate',
        name: 'Gate',
        status: 'active',
        quantity: 100,
        unit: 'per_action',
        priceUzs: 0,
        startsAt: new Date(Date.now() - 30 * 86_400_000),
        endsAt: new Date(Date.now() + 30 * 86_400_000),
        creative: { channel: '@sellzen_uz' },
        createdBy: '00000000-0000-4000-8000-000000000000',
      },
    });
  };
  const pass = (campaignId: string, userId: string) =>
    prisma.channelSubscription.create({
      data: { campaignId, userId, channel: '@sellzen_uz', state: 'verified' },
    });

  /** A winner-quality user: points, one friend, subscribed. */
  const contender = async (
    name: string,
    points: number,
    c: { id: string },
    subscribed = true,
    friends = 1,
  ) => {
    const u = await person(name);
    await xp(u.id, points, inDay());
    for (let i = 0; i < friends; i += 1) await friend(u.id);
    if (subscribed) await pass(c.id, u.id);
    return u;
  };

  it('ranks only people who pass every rule and fills VIP, Premium, Starter from the top', async () => {
    const c = await gateCampaign();
    const a = await contender('A', 900, c);
    const b = await contender('B', 800, c);
    const d = await contender('D', 700, c);
    await contender('Left out channel', 5000, c, false);
    await contender('No friends', 4000, c, true, 0);
    await contender('Low rank', 100, c);
    const old = await person('Yesterday only');
    await xp(old.id, 9999, new Date(periodRange('day', dayKey).start.getTime() - 3600_000));
    await friend(old.id);
    await pass(c.id, old.id);

    expect(await rec.snapshot('day', dayKey, now)).toBe(3);
    const rows = await prisma.prizeRecommendation.findMany({ orderBy: { rank: 'asc' } });
    expect(rows.map((r) => [r.tier, r.userId])).toEqual([
      ['vip', a.id],
      ['premium', b.id],
      ['starter', d.id],
    ]);
    // 900 points + 1 friend x 50 (default weight); the points before the period do not count.
    expect(rows[0]).toMatchObject({
      xp: 900,
      invites: 1,
      score: 950,
      channelsPassed: 1,
      channelsRequired: 1,
    });
    // A second run of the same period changes nothing.
    expect(await rec.snapshot('day', dayKey, now)).toBe(0);
    expect(await prisma.prizeRecommendation.count()).toBe(3);
  });

  it('does not count friends who share the inviter device or are not Telegram-verified', async () => {
    const c = await gateCampaign();
    const a = await person('A');
    await xp(a.id, 500, inDay());
    await pass(c.id, a.id);
    await prisma.userDevice.create({ data: { userId: a.id, clientDeviceId: 'dev-1' } });
    const clone = await friend(a.id);
    await prisma.userDevice.create({ data: { userId: clone.id, clientDeviceId: 'dev-1' } });
    await person('Guest friend', {
      signupRefUserId: a.id,
      createdAt: inUser(),
      isTelegramVerified: false,
    });
    const { rows } = await rec.standings('day', dayKey, now);
    expect(rows.find((r) => r.userId === a.id)).toMatchObject({
      invites: 0,
      eligible: false,
      reasons: ['few_invites'],
    });
  });

  describe('giving the prize', () => {
    const setup = async () => {
      const c = await gateCampaign();
      const a = await contender('A', 900, c);
      const b = await contender('B', 800, c);
      const s = await prisma.sponsor.findFirstOrThrow();
      const make = async (code: string) => {
        const p = await prisma.prize.create({
          data: {
            sponsorId: s.id,
            code,
            name: code.toUpperCase(),
            validityDays: 7,
            limitMode: 'manual',
            dailyMax: 100,
            inventory: { create: {} },
          },
        });
        await prizes.importCsv(p.id, 'c.csv', ['code', `${code}-1`, `${code}-2`].join('\n'), null);
        await prizes.setTodayLimit(p.id, 100, '00000000-0000-4000-8000-000000000000');
        return p;
      };
      const vip = await make('vip');
      const premium = await make('premium');
      await settings.set('rec.prize_vip', vip.id);
      await settings.set('rec.prize_premium', premium.id);
      await rec.snapshot('day', dayKey, now);
      return { a, b, vip };
    };

    it('moves the person to awarded, empties the slot and never refills it from below', async () => {
      const { a, b, vip } = await setup();
      const [first] = await prisma.prizeRecommendation.findMany({ where: { userId: a.id } });
      const result = await rec.award([first!.id], '00000000-0000-4000-8000-000000000000');
      expect(result).toEqual([{ id: first!.id, ok: true }]);

      expect(
        await prisma.prizeRecommendation.findUniqueOrThrow({ where: { id: first!.id } }),
      ).toMatchObject({
        status: 'awarded',
        prizeId: vip.id,
      });
      const pending = await rec.pending('day');
      expect(pending.map((p) => p.user.displayName)).toEqual(['B']);
      expect(pending.some((p) => p.tier === 'vip')).toBe(false);
      expect((await rec.awarded()).map((x) => x.user.displayName)).toEqual(['A']);
      expect(await prisma.voucher.count({ where: { userId: a.id } })).toBe(1);
      expect(await prisma.voucher.count({ where: { userId: b.id } })).toBe(0);
    });

    it('a winner leaves other lists and cannot be listed or awarded again', async () => {
      const { a } = await setup();
      const [first] = await prisma.prizeRecommendation.findMany({ where: { userId: a.id } });
      // The same person is also waiting in an older list.
      await prisma.prizeRecommendation.create({
        data: {
          periodType: 'week',
          periodKey: '2026-11-30',
          tier: 'starter',
          userId: a.id,
          rank: 3,
          xp: 1,
          invites: 1,
          invitesActive: 0,
          games: 0,
          channelsPassed: 1,
          channelsRequired: 1,
          score: 51,
        },
      });
      await rec.award([first!.id], '00000000-0000-4000-8000-000000000000');
      expect(
        await prisma.prizeRecommendation.count({ where: { userId: a.id, status: 'withdrawn' } }),
      ).toBe(1);

      const again = await rec.standings('day', dayKey, now);
      expect(again.rows.find((r) => r.userId === a.id)?.reasons).toContain('previous_winner');
      const [second] = await rec.award([first!.id], '00000000-0000-4000-8000-000000000000');
      expect(second).toMatchObject({ ok: false, code: 'NOT_PENDING' });
    });

    it('refuses when the person left a required channel, with no prize given', async () => {
      const { b } = await setup();
      vi.spyOn(gate, 'membership').mockResolvedValue('not_member');
      const [row] = await prisma.prizeRecommendation.findMany({ where: { userId: b.id } });
      const [res] = await rec.award([row!.id], '00000000-0000-4000-8000-000000000000');
      expect(res).toMatchObject({ ok: false, code: 'LEFT_CHANNEL' });
      expect(await prisma.voucher.count({ where: { userId: b.id } })).toBe(0);
      expect(
        (await prisma.prizeRecommendation.findUniqueOrThrow({ where: { id: row!.id } })).status,
      ).toBe('pending');
    });

    it('a group can be awarded at once; one failure does not stop the others', async () => {
      const { a, b } = await setup();
      await settings.set('rec.prize_premium', '');
      const rows = await prisma.prizeRecommendation.findMany({
        where: { userId: { in: [a.id, b.id] } },
      });
      const results = await rec.award(
        rows.map((r) => r.id),
        '00000000-0000-4000-8000-000000000000',
      );
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.find((r) => !r.ok)).toMatchObject({ code: 'PRIZE_NOT_SET' });
    });
  });

  describe('admin API', () => {
    const signIn = async (roleCode: string) => {
      const email = `${roleCode}@davra.test`;
      const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
      await prisma.adminUser.create({
        data: {
          email,
          displayName: roleCode,
          passwordHash: await hashPassword(PASSWORD),
          roles: { create: [{ roleId: role.id }] },
        },
      });
      const first = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email, password: PASSWORD })
        .expect(200);
      const secret: string = first.body.enroll.secret;
      const keys = await redis.keys('admin:totp:*');
      if (keys.length > 0) await redis.del(...keys);
      const verified = await http()
        .post('/api/v1/admin/auth/verify')
        .send({ challenge: first.body.challenge, code: generateSync({ secret }) })
        .expect(200);
      return {
        cookie: (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!,
        secret,
      };
    };
    const totp = async (secret: string) => {
      const keys = await redis.keys('admin:totp:*');
      if (keys.length > 0) await redis.del(...keys);
      return generateSync({ secret });
    };

    it('shows lists to the prize manager, hides them from others, and needs 2FA to give a prize', async () => {
      const c = await gateCampaign();
      await contender('A', 900, c);
      const staff = await signIn('prize_manager');
      const list = await http()
        .get('/api/v1/admin/recommendations?period=day')
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(list.body.items).toHaveLength(1);
      const id: string = list.body.items[0].id;

      await http()
        .post('/api/v1/admin/recommendations/award')
        .set('Cookie', staff.cookie)
        .set('X-Davra-Admin', '1')
        .send({ ids: [id] })
        .expect(403);
      const ok = await http()
        .post('/api/v1/admin/recommendations/award')
        .set('Cookie', staff.cookie)
        .set('X-Davra-Admin', '1')
        .set('X-Admin-Totp', await totp(staff.secret))
        .send({ ids: [id] })
        .expect(200);
      // No prize is configured for VIP yet, so the result is a clear error, not a crash.
      expect(ok.body.results[0]).toMatchObject({ ok: false, code: 'PRIZE_NOT_SET' });

      const analyst = await signIn('analyst');
      await http()
        .get('/api/v1/admin/recommendations?period=day')
        .set('Cookie', analyst.cookie)
        .expect(403);
    });
  });
});
