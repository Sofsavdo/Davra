import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlertsService } from '../src/modules/alerts/alerts.service';
import { hashPassword } from '../src/modules/admin/password';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

describe('Alerts centre (Q55)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  let alerts: AlertsService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    alerts = app.get(AlertsService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
    vi.restoreAllMocks();
  });
  afterAll(() => app.close());

  const signIn = async (roleCode: string) => {
    const email = `${roleCode}@davra.test`;
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    const admin = await prisma.adminUser.create({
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
    const keys = await redis.keys('admin:totp:*');
    if (keys.length > 0) await redis.del(...keys);
    const verified = await http()
      .post('/api/v1/admin/auth/verify')
      .send({
        challenge: first.body.challenge,
        code: generateSync({ secret: first.body.enroll.secret }),
      })
      .expect(200);
    return {
      id: admin.id,
      cookie: (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!,
    };
  };

  const lowStockPrize = async () => {
    const sponsor = await prisma.sponsor.create({
      data: {
        name: 'S',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
    return prisma.prize.create({
      data: {
        sponsorId: sponsor.id,
        code: 'low',
        name: 'Low',
        limitMode: 'manual',
        dailyMax: 1,
        inventory: { create: { total: 3, remaining: 3 } },
      },
    });
  };

  it('a scan raises a live condition once and resolves it when it clears', async () => {
    const prize = await lowStockPrize();
    expect(await alerts.scan()).toMatchObject({ raised: 1 });
    expect(await alerts.scan()).toMatchObject({ raised: 0 }); // same condition: updated, not duplicated
    expect(await prisma.adminAlert.count({ where: { status: 'open' } })).toBe(1);

    await prisma.prizeInventory.update({
      where: { prizeId: prize.id },
      data: { total: 50, remaining: 50 },
    });
    expect(await alerts.scan()).toMatchObject({ resolved: 1 });
    expect(await prisma.adminAlert.count({ where: { status: { not: 'resolved' } } })).toBe(0);
  });

  it('an acknowledged alert stays off the badge until the condition gets worse', async () => {
    await lowStockPrize();
    await alerts.scan();
    const admin = await signIn('super_admin');
    const row = await prisma.adminAlert.findFirstOrThrow();
    await http()
      .post(`/api/v1/admin/alerts/${row.id}/ack`)
      .set('Cookie', admin.cookie)
      .set('X-Davra-Admin', '1')
      .expect(200);
    expect(
      (await http().get('/api/v1/admin/alerts/summary').set('Cookie', admin.cookie)).body,
    ).toEqual({ open: 0 });

    // A second low prize makes the count grow: the badge comes back.
    const sponsor = await prisma.sponsor.findFirstOrThrow();
    await prisma.prize.create({
      data: {
        sponsorId: sponsor.id,
        code: 'low2',
        name: 'Low2',
        limitMode: 'manual',
        dailyMax: 1,
        inventory: { create: { total: 1, remaining: 1 } },
      },
    });
    await alerts.scan();
    expect(
      (await http().get('/api/v1/admin/alerts/summary').set('Cookie', admin.cookie)).body,
    ).toEqual({ open: 1 });
    const list = await http().get('/api/v1/admin/alerts').set('Cookie', admin.cookie).expect(200);
    expect(list.body.items[0]).toMatchObject({ kind: 'lowStock', count: 2, section: 'prizes' });
  });

  it('a new alert is posted to the webhook when one is configured, and a failing webhook is harmless', async () => {
    process.env.ALERTS_WEBHOOK_URL = 'https://hooks.test/alert';
    const fetchMock = vi.fn().mockRejectedValue(new Error('down'));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await lowStockPrize();
      await alerts.scan();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
        kind: 'lowStock',
        severity: 'bad',
      });
      expect(await prisma.adminAlert.count()).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      delete process.env.ALERTS_WEBHOOK_URL;
    }
  });

  it('old one-off event alerts close themselves', async () => {
    await alerts.raise({
      kind: 'gateAbandonment',
      key: 'gate:x:old',
      severity: 'warn',
      section: 'analytics',
    });
    await prisma.adminAlert.updateMany({
      data: { createdAt: new Date(Date.now() - 4 * 86_400_000) },
    });
    await alerts.scan();
    expect((await prisma.adminAlert.findFirstOrThrow()).status).toBe('resolved');
  });

  it('is closed to strangers', async () => {
    await http().get('/api/v1/admin/alerts').expect(401);
    await http().post('/api/v1/admin/alerts/ack-all').expect(401);
  });
});
