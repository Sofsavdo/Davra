import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

describe('admin insights (TZ 8.2, 11)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
  });
  afterAll(() => app.close());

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
    if (!first.body.challenge) {
      return (first.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    }
    const keys = await redis.keys('admin:totp:*');
    if (keys.length > 0) await redis.del(...keys);
    const verified = await http()
      .post('/api/v1/admin/auth/verify')
      .send({
        challenge: first.body.challenge,
        code: generateSync({ secret: first.body.enroll.secret }),
      })
      .expect(200);
    return (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  };

  const guest = async (name: string, src?: string) => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus', src })
      .expect(200);
    return { id: res.body.user.id as string, token: res.body.accessToken as string };
  };

  it('counts people online by place from heartbeats; names only with users.read', async () => {
    const a = await guest('Aziz');
    const b = await guest('Bek');
    await http()
      .post('/api/v1/presence')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ place: 'game:memory', platform: 'miniapp' })
      .expect(204);
    await http()
      .post('/api/v1/presence')
      .set('Authorization', `Bearer ${b.token}`)
      .send({ place: 'home', platform: 'web' })
      .expect(204);
    // anonymous and malformed beats are ignored / rejected
    await http().post('/api/v1/presence').send({ place: 'home', platform: 'web' }).expect(204);
    await http()
      .post('/api/v1/presence')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ place: 'Bad Place!', platform: 'web' })
      .expect(400);

    const su = await signIn('super_admin');
    const live = await http().get('/api/v1/admin/insights/live').set('Cookie', su).expect(200);
    expect(live.body.online).toBe(2);
    expect(live.body.byPlace).toEqual(
      expect.arrayContaining([
        { key: 'game:memory', count: 1 },
        { key: 'home', count: 1 },
      ]),
    );
    expect(live.body.byPlatform).toHaveLength(2);
    expect(live.body.people.map((p: { name: string }) => p.name).sort()).toEqual(['Aziz', 'Bek']);

    const analyst = await signIn('analyst');
    const anon = await http().get('/api/v1/admin/insights/live').set('Cookie', analyst).expect(200);
    expect(anon.body.online).toBe(2);
    expect(anon.body.people).toEqual([]);
    await http().get('/api/v1/admin/insights/referrers').set('Cookie', analyst).expect(403);
  });

  it('ranks inviters and builds the share funnel and source table', async () => {
    const ref = await prisma.user.create({
      data: { publicId: 'ref00001', displayName: 'Inviter' },
    });
    for (let i = 0; i < 3; i += 1) {
      const u = await prisma.user.create({
        data: {
          publicId: `inv0000${i}`,
          displayName: `F${i}`,
          signupRefUserId: ref.id,
          signupSrc: 'telegram',
          lastActiveAt: i === 0 ? new Date(Date.now() + 2 * 86_400_000) : null,
        },
      });
      await prisma.shareEvent.create({
        data: {
          objectType: 'quiz',
          objectId: 'q1',
          event: 'open',
          refUserId: ref.id,
          src: 'telegram',
        },
      });
      await prisma.shareEvent.create({
        data: {
          objectType: 'quiz',
          objectId: 'q1',
          event: 'answer',
          userId: u.id,
          refUserId: ref.id,
          src: 'telegram',
        },
      });
    }
    await prisma.user.create({
      data: { publicId: 'solo0001', displayName: 'Solo', signupSrc: 'instagram' },
    });
    await prisma.shareEvent.create({
      data: {
        objectType: 'quiz',
        objectId: 'q1',
        event: 'share_click',
        userId: ref.id,
        src: 'telegram',
      },
    });

    const su = await signIn('super_admin');
    const refs = await http()
      .get('/api/v1/admin/insights/referrers?days=7')
      .set('Cookie', su)
      .expect(200);
    expect(refs.body.rows[0]).toMatchObject({
      name: 'Inviter',
      invited: 3,
      returned: 1,
      shares: 1,
      opens: 3,
      conversion: 1,
    });
    expect(refs.body.totals).toMatchObject({ referred: 3, referrers: 1, newUsers: 5 });

    const funnel = await http()
      .get('/api/v1/admin/insights/funnel?days=7')
      .set('Cookie', su)
      .expect(200);
    const step = (k: string) => funnel.body.steps.find((s: { key: string }) => s.key === k).count;
    expect([
      step('shares'),
      step('opens'),
      step('answers'),
      step('signups'),
      step('returned'),
    ]).toEqual([1, 3, 3, 3, 1]);
    expect(funnel.body.bySrc[0]).toMatchObject({ src: 'telegram', opens: 3, answers: 3 });

    const sources = await http()
      .get('/api/v1/admin/insights/sources?days=7')
      .set('Cookie', su)
      .expect(200);
    expect(sources.body.bySrc).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: 'telegram', signups: 3, referred: 3 }),
        expect.objectContaining({ src: 'instagram', signups: 1 }),
      ]),
    );
    expect(sources.body.daily.length).toBeGreaterThanOrEqual(7);
  });

  it('shows promo code stock, redeem rate and Sellzen order state per prize', async () => {
    const sponsor = await prisma.sponsor.create({
      data: {
        name: 'Sellzen',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
    const prize = await prisma.prize.create({
      data: {
        sponsorId: sponsor.id,
        code: 'starter',
        name: 'Starter',
        connector: 'sellzen',
        connectorTier: 'starter',
      },
    });
    const batch = await prisma.voucherBatch.create({
      data: { prizeId: prize.id, filename: 'sellzen', imported: 3, duplicates: 0, invalid: 0 },
    });
    const user = await prisma.user.create({
      data: { publicId: 'vw000001', displayName: 'W', isTelegramVerified: true },
    });
    const mk = (status: 'available' | 'delivered' | 'redeemed', n: number) =>
      prisma.voucher.create({
        data: {
          prizeId: prize.id,
          batchId: batch.id,
          codeEnc: `enc${n}`,
          codeHash: `hash${n}`,
          status,
          ...(status === 'available' ? {} : { userId: user.id, assignedAt: new Date() }),
        },
      });
    await mk('available', 1);
    await mk('delivered', 2);
    const used = await mk('redeemed', 3);
    await prisma.voucherEvent.create({
      data: { voucherId: used.id, toStatus: 'redeemed', actorType: 'webhook' },
    });
    await prisma.connectorBatch.create({
      data: { prizeId: prize.id, requested: 20, status: 'failed', error: 'timeout' },
    });

    const pm = await signIn('prize_manager');
    const res = await http().get('/api/v1/admin/insights/vouchers').set('Cookie', pm).expect(200);
    expect(res.body.prizes[0]).toMatchObject({
      name: 'Starter',
      sponsor: 'Sellzen',
      connector: 'sellzen',
      available: 1,
      delivered: 1,
      redeemed: 1,
      given: 2,
      redeemRate: 0.5,
    });
    expect(res.body.sellzen).toMatchObject({ prizes: 1, failedBatches: 1 });
    expect(res.body.batches[0]).toMatchObject({
      status: 'failed',
      error: 'timeout',
      requested: 20,
    });
    expect(res.body.events[0]).toMatchObject({ to: 'redeemed', prize: 'Starter' });
    expect(JSON.stringify(res.body)).not.toContain('enc1');
  });
});
