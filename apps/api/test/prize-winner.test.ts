import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { createHmac } from 'node:crypto';
import { vi } from 'vitest';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PrizeAwardService } from '../src/modules/prizes/prize-award.service';
import { PrizeLifecycleService } from '../src/modules/prizes/prize-lifecycle.service';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { VoucherAssignmentService } from '../src/modules/prizes/voucher-assignment.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';
interface Staff {
  cookie: string;
  secret: string;
}

describe('Winner flow and voucher lifecycle (TZ 6.3, 6.7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  let prizes: PrizesService;
  let assignment: VoucherAssignmentService;
  let award: PrizeAwardService;
  let lifecycle: PrizeLifecycleService;
  let notifications: NotificationsService;
  const http = () => request(app.getHttpServer());
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    prizes = app.get(PrizesService);
    assignment = app.get(VoucherAssignmentService);
    award = app.get(PrizeAwardService);
    lifecycle = app.get(PrizeLifecycleService);
    notifications = app.get(NotificationsService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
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
  const person = async (verified = true) => {
    n += 1;
    return prisma.user.create({
      data: {
        publicId: `pz${String(n).padStart(6, '0')}`,
        displayName: `U${n}`,
        isTelegramVerified: verified,
        lastActiveAt: new Date(),
      },
    });
  };
  const open = (prizeId: string, limit = 1000) =>
    prizes.setTodayLimit(prizeId, limit, '00000000-0000-4000-8000-000000000000');

  const DAY = 86_400_000;
  const grant = (prizeId: string, userId: string, key: string) =>
    award.awardNow({ prizeId, userId, idempotencyKey: key, source: 'test' });
  const setup = async () => {
    const p = await prize();
    await stock(p.id, 3);
    await open(p.id);
    return { p, user: await person() };
  };

  it('a win assigns a voucher, notifies the user once and refuses restricted accounts', async () => {
    const { p, user } = await setup();
    const notify = vi.spyOn(notifications, 'notify').mockResolvedValue('queued');
    const first = await grant(p.id, user.id, 'w1');
    await grant(p.id, user.id, 'w1');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      user.id,
      'prize_won',
      expect.objectContaining({ voucherId: first.voucherId, claimDays: 7 }),
    );
    const stored = await prisma.voucher.findUniqueOrThrow({ where: { id: first.voucherId } });
    const days = (stored.claimBy!.getTime() - Date.now()) / DAY;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    const bad = await person();
    await prisma.userRestriction.create({
      data: { userId: bad.id, kind: 'prizes', reason: 'fraud' },
    });
    await expect(grant(p.id, bad.id, 'w2')).rejects.toMatchObject({
      response: { code: 'PRIZE_NOT_ELIGIBLE' },
    });
    expect((await prizes.inventory(p.id)).remaining).toBe(2);
    notify.mockRestore();
  });

  it('an unclaimed voucher returns to stock after the claim window and can be won again', async () => {
    const { p, user } = await setup();
    const won = await grant(p.id, user.id, 'c1');
    await prisma.voucher.update({
      where: { id: won.voucherId },
      data: { claimBy: new Date(Date.now() - 1000) },
    });
    await expect(assignment.reveal(won.voucherId, user.id)).rejects.toMatchObject({
      response: { code: 'CLAIM_WINDOW_CLOSED' },
    });

    expect(await lifecycle.tick()).toMatchObject({ returned: 1 });
    const back = await prisma.voucher.findUniqueOrThrow({ where: { id: won.voucherId } });
    expect(back).toMatchObject({
      status: 'available',
      userId: null,
      idempotencyKey: null,
      claimBy: null,
    });
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 3, assigned: 0 });
    const events = await prisma.voucherEvent.findMany({
      where: { voucherId: won.voucherId },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((e) => e.toStatus)).toEqual(['available', 'assigned', 'available']);
    expect(await lifecycle.tick()).toMatchObject({ returned: 0 });
    await expect(grant(p.id, user.id, 'c1')).resolves.toMatchObject({ repeated: false });
  });

  it('a claimed voucher stays with its owner; expired ones leave without returning to stock', async () => {
    const { p, user } = await setup();
    const won = await grant(p.id, user.id, 'e1');
    await assignment.reveal(won.voucherId, user.id);
    await prisma.voucher.update({
      where: { id: won.voucherId },
      data: { claimBy: new Date(Date.now() - 1000) },
    });
    expect(await lifecycle.tick()).toMatchObject({ returned: 0, expired: 0 });
    await prisma.voucher.update({
      where: { id: won.voucherId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await lifecycle.tick()).toMatchObject({ expired: 1 });
    expect((await prisma.voucher.findUniqueOrThrow({ where: { id: won.voucherId } })).status).toBe(
      'expired',
    );
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 2, expired: 1 });
    await expect(assignment.reveal(won.voucherId, user.id)).rejects.toMatchObject({
      response: { code: 'VOUCHER_NOT_FOUND' },
    });
  });

  it('the owner is reminded 3 days before the end, once', async () => {
    const { p, user } = await setup();
    const notify = vi.spyOn(notifications, 'notify').mockResolvedValue('queued');
    const won = await grant(p.id, user.id, 'r1');
    notify.mockClear();
    expect(await lifecycle.tick()).toMatchObject({ reminded: 0 });
    await prisma.voucher.update({
      where: { id: won.voucherId },
      data: { expiresAt: new Date(Date.now() + 2 * DAY) },
    });
    expect(await lifecycle.tick()).toMatchObject({ reminded: 1 });
    expect(await lifecycle.tick()).toMatchObject({ reminded: 0 });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      user.id,
      'prize_expiring',
      expect.objectContaining({ days: 2 }),
    );
    notify.mockRestore();
  });

  it('redeeming works only for a claimed voucher and is idempotent', async () => {
    const { p, user } = await setup();
    const won = await grant(p.id, user.id, 'd1');
    await expect(lifecycle.redeem(won.voucherId, { type: 'admin' })).rejects.toMatchObject({
      response: { code: 'VOUCHER_NOT_REDEEMABLE' },
    });
    await assignment.reveal(won.voucherId, user.id);
    expect(await lifecycle.redeem(won.voucherId, { type: 'admin' })).toMatchObject({
      repeated: false,
    });
    expect(await lifecycle.redeem(won.voucherId, { type: 'admin' })).toMatchObject({
      repeated: true,
    });
    expect(await prizes.inventory(p.id)).toMatchObject({ redeemed: 1 });
  });

  it('the sponsor webhook needs the per-prize signature; the admin can also mark a code as used', async () => {
    const boss = await signIn();
    const { p, user } = await setup();
    const won = await grant(p.id, user.id, 'h1');
    const shown = await assignment.reveal(won.voucherId, user.id);
    const url = `/api/v1/webhooks/prizes/${p.id}/redeemed`;

    await http().post(url).send({ code: shown.code }).expect(401);
    await adminPost(boss, `/prizes/${p.id}/webhook-secret`).expect(403);
    const issued = await adminPost(
      boss,
      `/prizes/${p.id}/webhook-secret`,
      undefined,
      await code(boss),
    ).expect(200);
    const sign = (value: string) =>
      createHmac('sha256', issued.body.secret as string)
        .update(value)
        .digest('hex');
    await http()
      .post(url)
      .set('X-Davra-Signature', sign('other'))
      .send({ code: shown.code })
      .expect(401);
    await http()
      .post(url)
      .set('X-Davra-Signature', sign(shown.code))
      .send({ code: shown.code })
      .expect(200);
    expect((await prisma.voucher.findUniqueOrThrow({ where: { id: won.voucherId } })).status).toBe(
      'redeemed',
    );
    await http()
      .post(url)
      .set('X-Davra-Signature', sign('NOPE'))
      .send({ code: 'NOPE' })
      .expect(404);

    const second = await grant(p.id, (await person()).id, 'h2');
    const owner = (await prisma.voucher.findUniqueOrThrow({ where: { id: second.voucherId } }))
      .userId!;
    await assignment.reveal(second.voucherId, owner);
    await adminPost(boss, `/vouchers/${second.voucherId}/redeem`).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'voucher.redeem' } })).toBe(1);
  });
});
