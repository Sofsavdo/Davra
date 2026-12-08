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

describe('Admin attention and system health (TZ 8.2.1, 8.2.13)', () => {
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

  it('lists only the things that need a human, with the section to open', async () => {
    const cookie = await signIn('analyst');
    const empty = await http().get('/api/v1/admin/attention').set('Cookie', cookie).expect(200);
    expect(empty.body.items).toEqual([]);

    const sponsor = await prisma.sponsor.create({
      data: {
        name: 'S',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
    await prisma.prize.create({
      data: {
        sponsorId: sponsor.id,
        code: 'low',
        name: 'Low',
        limitMode: 'manual',
        dailyMax: 1,
        inventory: { create: { total: 3, remaining: 3 } },
      },
    });
    const res = await http().get('/api/v1/admin/attention').set('Cookie', cookie).expect(200);
    expect(res.body.items).toEqual([
      { key: 'lowStock', count: 1, section: 'prizes', severity: 'bad' },
    ]);
  });

  it('shows database, queues and partner state', async () => {
    const cookie = await signIn('analyst');
    const res = await http().get('/api/v1/admin/system-health').set('Cookie', cookie).expect(200);
    expect(res.body.database.ok).toBe(true);
    expect(res.body.queues.map((q: { name: string }) => q.name)).toEqual([
      'notifications',
      'maintenance',
      'broadcast',
    ]);
    expect(res.body.sellzen).toHaveProperty('configured');
  });

  it('is closed to a person who is not signed in', async () => {
    await http().get('/api/v1/admin/attention').expect(401);
    await http().get('/api/v1/admin/system-health').expect(401);
  });
});
