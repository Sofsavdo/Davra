import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PrizeAwardService } from '../src/modules/prizes/prize-award.service';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';
interface Staff {
  cookie: string;
  secret: string;
}

describe('Winner review (TZ 7.5, Q71)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  let prizes: PrizesService;
  let award: PrizeAwardService;
  let settings: SettingsService;
  let notify: ReturnType<typeof vi.spyOn>;
  const http = () => request(app.getHttpServer());
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    prizes = app.get(PrizesService);
    award = app.get(PrizeAwardService);
    settings = app.get(SettingsService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
    vi.restoreAllMocks();
    notify = vi.spyOn(app.get(NotificationsService), 'notify').mockResolvedValue('queued');
  });
  afterAll(() => app.close());

  const signIn = async (roleCode = 'super_admin'): Promise<Staff> => {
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
  const code = async (s: Staff) => {
    const keys = await redis.keys('admin:totp:*');
    if (keys.length > 0) await redis.del(...keys);
    return generateSync({ secret: s.secret });
  };
  const adminPost = (s: Staff, path: string, body?: object, totp?: string) => {
    let r = http().post(`/api/v1/admin${path}`).set('Cookie', s.cookie).set('X-Davra-Admin', '1');
    if (totp) r = r.set('X-Admin-Totp', totp);
    return body ? r.send(body) : r;
  };

  const sponsor = () =>
    prisma.sponsor.create({
      data: {
        name: 'Sellzen',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
  const prize = async (over: Record<string, unknown> = {}) => {
    const s = await sponsor();
    n += 1;
    return prisma.prize.create({
      data: {
        sponsorId: s.id,
        code: `p${n}`,
        name: `Prize ${n}`,
        validityDays: 30,
        limitMode: 'manual',
        dailyMax: 1000,
        inventory: { create: {} },
        ...over,
      },
    });
  };
  const stock = async (prizeId: string, count: number) => {
    const csv = [
      'code',
      ...Array.from({ length: count }, (_, i) => `CODE-${prizeId.slice(0, 4)}-${i + 1}`),
    ].join('\n');
    return prizes.importCsv(prizeId, 'codes.csv', csv, null);
  };
  const open = (prizeId: string, limit = 1000) =>
    prizes.setTodayLimit(prizeId, limit, '00000000-0000-4000-8000-000000000000');

  const tgPerson = async (telegramId = 1000n + BigInt(n + 1)) => {
    n += 1;
    return prisma.user.create({
      data: {
        publicId: `rv${String(n).padStart(6, '0')}`,
        displayName: `U${n}`,
        isTelegramVerified: true,
        lastActiveAt: new Date(),
        telegramIdentity: { create: { telegramId } },
      },
    });
  };
  const grant = (prizeId: string, userId: string, key = `k-${userId}`, approvedBy?: string) =>
    award.award({ prizeId, userId, idempotencyKey: key, source: 'test', approvedBy });
  const remaining = async (prizeId: string) =>
    (await prisma.prizeInventory.findUniqueOrThrow({ where: { prizeId } })).remaining;

  it('an ordinary prize is given at once', async () => {
    const p = await prize();
    await stock(p.id, 2);
    await open(p.id);
    const u = await tgPerson();
    expect(await grant(p.id, u.id)).toMatchObject({ repeated: false });
    expect(await remaining(p.id)).toBe(1);
  });

  it('a high-value prize is held: no voucher, no stock used, same answer on repeat', async () => {
    const p = await prize({ reviewRequired: true });
    await stock(p.id, 2);
    await open(p.id);
    const u = await tgPerson();
    const first = await grant(p.id, u.id);
    expect(first).toMatchObject({ pending: true, reason: 'high_value' });
    expect(await grant(p.id, u.id)).toEqual(first);
    expect(await remaining(p.id)).toBe(2);
    expect(await prisma.voucher.count({ where: { userId: u.id } })).toBe(0);
    expect(await prisma.prizeReview.count()).toBe(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it('approving gives the voucher once and tells the winner; a repeat award returns the same voucher', async () => {
    const p = await prize({ reviewRequired: true });
    await stock(p.id, 2);
    await open(p.id);
    const u = await tgPerson();
    const held = (await grant(p.id, u.id)) as { reviewId: string };
    const admin = { id: '00000000-0000-4000-8000-000000000000' };
    const given = await award.approve(held.reviewId, admin.id, 'checked');
    expect(await remaining(p.id)).toBe(1);
    expect(notify).toHaveBeenCalledWith(
      u.id,
      'prize_won',
      expect.objectContaining({ voucherId: given.voucherId }),
    );
    expect(await grant(p.id, u.id)).toMatchObject({ voucherId: given.voucherId, repeated: true });
    await expect(award.approve(held.reviewId, admin.id)).rejects.toMatchObject({
      response: { code: 'REVIEW_NOT_PENDING' },
    });
  });

  it('rejecting leaves stock alone and the person cannot get it by trying again', async () => {
    const p = await prize({ reviewRequired: true });
    await stock(p.id, 1);
    await open(p.id);
    const u = await tgPerson();
    const held = (await grant(p.id, u.id)) as { reviewId: string };
    const admin = { id: '00000000-0000-4000-8000-000000000000' };
    await award.reject(held.reviewId, admin.id, 'looks fake');
    expect(await remaining(p.id)).toBe(1);
    await expect(grant(p.id, u.id)).rejects.toMatchObject({
      response: { code: 'PRIZE_NOT_ELIGIBLE' },
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it('a staff-approved award skips the high-value review, but a new Telegram account is still held', async () => {
    const p = await prize({ reviewRequired: true });
    await stock(p.id, 3);
    await open(p.id);
    const admin = { id: '00000000-0000-4000-8000-000000000000' };
    const old = await tgPerson(500n);
    expect(await grant(p.id, old.id, 'a', admin.id)).toMatchObject({ repeated: false });

    await settings.set('prizes.new_account_tg_id_above', 8_000_000_000);
    const fresh = await tgPerson(8_500_000_000n);
    expect(await grant(p.id, fresh.id, 'b', admin.id)).toMatchObject({
      pending: true,
      reason: 'new_account',
    });
    // The threshold is a setting: 0 switches the check off.
    await settings.set('prizes.new_account_tg_id_above', 0);
    const fresh2 = await tgPerson(8_600_000_000n);
    expect(await grant(p.id, fresh2.id, 'c', admin.id)).toMatchObject({ repeated: false });
  });

  describe('admin API', () => {
    it('lists held winners with facts to judge by, and approving needs the permission and 2FA', async () => {
      const p = await prize({ reviewRequired: true });
      await stock(p.id, 1);
      await open(p.id);
      const u = await tgPerson();
      const held = (await grant(p.id, u.id)) as { reviewId: string };

      const mod = await signIn('moderator');
      await http().get('/api/v1/admin/prize-reviews').set('Cookie', mod.cookie).expect(403);

      const staff = await signIn('prize_manager');
      const list = await http()
        .get('/api/v1/admin/prize-reviews')
        .set('Cookie', staff.cookie)
        .expect(200);
      expect(list.body.items[0]).toMatchObject({
        id: held.reviewId,
        reason: 'high_value',
        user: { publicId: u.publicId, accountAgeDays: 0, invitedFriends: 0 },
      });
      await adminPost(staff, `/prize-reviews/${held.reviewId}/approve`, {}).expect(403);
      await adminPost(
        staff,
        `/prize-reviews/${held.reviewId}/approve`,
        { note: 'ok' },
        await code(staff),
      ).expect(200);
      expect(await prisma.voucher.count({ where: { userId: u.id } })).toBe(1);
      const done = await http()
        .get('/api/v1/admin/prize-reviews?status=approved')
        .set('Cookie', staff.cookie);
      expect(done.body.items).toHaveLength(1);
    });
  });
});
