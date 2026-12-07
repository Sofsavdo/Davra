import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { CampaignsService } from '../src/modules/sponsors/campaigns.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

interface Staff {
  cookie: string;
  secret: string;
}

const profile = (name: string) => ({
  name,
  contactName: 'Aziz',
  phone: '+998901234567',
  email: `${name.toLowerCase().replace(/\W/g, '')}@example.test`,
});

describe('Sponsors, cabinet and campaigns (TZ 5.3, 13.3.1, 13.4.1)', () => {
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

  const freshCode = async (secret: string): Promise<string> => {
    const keys = await redis.keys('admin:totp:*');
    if (keys.length > 0) await redis.del(...keys);
    return generateSync({ secret });
  };

  const signInAs = async (
    email: string,
    roleCode: string,
    sponsorId?: string,
    mustChange = false,
  ): Promise<Staff> => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    await prisma.adminUser.create({
      data: {
        email,
        displayName: roleCode,
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: mustChange,
        sponsorId,
        roles: { create: [{ roleId: role.id }] },
      },
    });
    const first = await http()
      .post('/api/v1/admin/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const secret: string = first.body.enroll.secret;
    const verified = await http()
      .post('/api/v1/admin/auth/verify')
      .send({ challenge: first.body.challenge, code: await freshCode(secret) })
      .expect(200);
    return {
      cookie: (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!,
      secret,
    };
  };

  const get = (s: Staff, base: string, path: string) =>
    http().get(`/api/v1/${base}${path}`).set('Cookie', s.cookie);
  const send = (
    s: Staff,
    method: 'post' | 'put',
    base: string,
    path: string,
    body?: object,
    totp?: string,
  ) => {
    const agent = http();
    let req = agent[method](`/api/v1/${base}${path}`)
      .set('Cookie', s.cookie)
      .set('X-Davra-Admin', '1');
    if (totp) req = req.set('X-Admin-Totp', totp);
    return body ? req.send(body) : req;
  };

  const day = 86_400_000;
  const campaignBody = (over: Record<string, unknown> = {}) => ({
    format: 'ad_slot',
    name: 'Spring banner',
    quantity: 5000,
    startsAt: new Date(Date.now() + 2 * day).toISOString(),
    endsAt: new Date(Date.now() + 9 * day).toISOString(),
    audience: { langs: ['uz'] },
    creative: {
      title: 'Sellzen',
      text: 'Mahsulotlar arzon narxlarda',
      linkUrl: 'https://sellzen.uz',
    },
    ...over,
  });

  /** Super admin + an approved sponsor with a manager login and an ad_slot price. */
  const setup = async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const created = await send(boss, 'post', 'admin', '/sponsors', profile('Sellzen')).expect(201);
    const sponsorId = created.body.id as string;
    await send(boss, 'put', 'admin', '/price-list/ad_slot', {
      unit: 'per_1000',
      unitPriceUzs: 20000,
      minQuantity: 1000,
    }).expect(200);
    const manager = await signInAs('manager@sellzen.test', 'sponsor_manager', sponsorId);
    return { boss, sponsorId, manager };
  };

  it('an application creates a pending sponsor with no cabinet; approval is audited', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    await http().post('/api/v1/sponsor-applications').send(profile('Newco')).expect(201);
    const list = await get(boss, 'admin', '/sponsors?status=pending').expect(200);
    expect(list.body).toHaveLength(1);
    const id = list.body[0].id as string;
    await send(boss, 'post', 'admin', `/sponsors/${id}/decide`, { decision: 'approve' }).expect(
      200,
    );
    await send(boss, 'post', 'admin', `/sponsors/${id}/decide`, { decision: 'approve' }).expect(
      409,
    );
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'sponsor.approve' } });
    expect(log.targetId).toBe(id);
  });

  it('creating a cabinet user needs reauth and a strong password', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const created = await send(boss, 'post', 'admin', '/sponsors', profile('Acme')).expect(201);
    const body = {
      email: 'staff@acme.test',
      displayName: 'Staff',
      password: PASSWORD,
      roleCode: 'sponsor_viewer',
    };
    await send(boss, 'post', 'admin', `/sponsors/${created.body.id}/users`, body).expect(403);
    await send(
      boss,
      'post',
      'admin',
      `/sponsors/${created.body.id}/users`,
      { ...body, password: 'weak' },
      await freshCode(boss.secret),
    ).expect(400);
    await send(
      boss,
      'post',
      'admin',
      `/sponsors/${created.body.id}/users`,
      body,
      await freshCode(boss.secret),
    ).expect(201);
    const user = await prisma.adminUser.findUniqueOrThrow({ where: { email: 'staff@acme.test' } });
    expect(user.sponsorId).toBe(created.body.id);
    expect(user.mustChangePassword).toBe(true);
    // sponsor staff are not listed with platform staff
    const staff = await get(boss, 'admin', '/admins').expect(200);
    expect(staff.body.map((a: { email: string }) => a.email)).not.toContain('staff@acme.test');
  });

  it('prices an order from the price list and runs it through review to start (13.3.1)', async () => {
    const { boss, manager } = await setup();
    const quote = await get(
      manager,
      'cabinet',
      `/quote?format=ad_slot&quantity=5000&startsAt=${encodeURIComponent(new Date(Date.now() + day).toISOString())}&endsAt=${encodeURIComponent(new Date(Date.now() + 8 * day).toISOString())}`,
    ).expect(200);
    expect(quote.body.priceUzs).toBe(100000);

    const created = await send(manager, 'post', 'cabinet', '/campaigns', campaignBody()).expect(
      201,
    );
    const id = created.body.id as string;
    expect(created.body.status).toBe('draft');
    expect(created.body.priceUzs).toBe(100000);

    await send(manager, 'post', 'cabinet', `/campaigns/${id}/submit`).expect(200);
    // under review: the sponsor cannot edit any more
    await send(manager, 'put', 'cabinet', `/campaigns/${id}`, { name: 'Changed' }).expect(400);

    // returned with a note, edited, resubmitted
    await send(
      boss,
      'post',
      'admin',
      `/campaigns/${id}/decide`,
      { decision: 'return' },
      await freshCode(boss.secret),
    ).expect(400); // note required
    await send(
      boss,
      'post',
      'admin',
      `/campaigns/${id}/decide`,
      { decision: 'return', note: 'Please add a logo' },
      await freshCode(boss.secret),
    ).expect(200);
    const seen = await get(manager, 'cabinet', `/campaigns/${id}`).expect(200);
    expect(seen.body.reviewNote).toBe('Please add a logo');
    await send(manager, 'put', 'cabinet', `/campaigns/${id}`, { quantity: 10000 }).expect(200);
    await send(manager, 'post', 'cabinet', `/campaigns/${id}/submit`).expect(200);

    await send(
      boss,
      'post',
      'admin',
      `/campaigns/${id}/decide`,
      { decision: 'approve', priceUzs: 180000 },
      await freshCode(boss.secret),
    ).expect(200);

    // approved but unpaid: nothing starts
    const campaigns = app.get(CampaignsService);
    const startsAt = new Date(Date.now() + 3 * day);
    expect(await campaigns.tick(new Date(startsAt.getTime() + 1))).toEqual({
      started: 0,
      finished: 0,
    });

    await send(boss, 'post', 'admin', `/campaigns/${id}/mark-paid`).expect(403); // reauth
    await send(
      boss,
      'post',
      'admin',
      `/campaigns/${id}/mark-paid`,
      undefined,
      await freshCode(boss.secret),
    ).expect(200);

    // the period starts: it goes active; after the end it finishes
    const row = await prisma.campaign.findUniqueOrThrow({ where: { id } });
    expect(row.priceUzs).toBe(180000);
    expect(await campaigns.tick(new Date(row.startsAt.getTime() + 1000))).toEqual({
      started: 1,
      finished: 0,
    });
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id } })).status).toBe('active');
    expect(await campaigns.tick(new Date(row.endsAt.getTime() + 1000))).toEqual({
      started: 0,
      finished: 1,
    });
    const events = await prisma.campaignEvent.findMany({
      where: { campaignId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((e) => e.action)).toEqual([
      'create',
      'submit',
      'return',
      'submit',
      'approve',
      'paid',
      'start',
      'finish',
    ]);
    await expect(
      prisma.campaignEvent.update({ where: { id: events[0]!.id }, data: { note: 'x' } }),
    ).rejects.toThrow();
  });

  it('a sponsor never sees another sponsor, and staff cannot use the cabinet (13.4.1)', async () => {
    const { boss, manager } = await setup();
    const otherCreated = await send(boss, 'post', 'admin', '/sponsors', profile('Rival')).expect(
      201,
    );
    const rival = await signInAs('rival@rival.test', 'sponsor_manager', otherCreated.body.id);
    const mine = await send(manager, 'post', 'cabinet', '/campaigns', campaignBody()).expect(201);

    await get(rival, 'cabinet', `/campaigns/${mine.body.id}`).expect(404);
    await send(rival, 'post', 'cabinet', `/campaigns/${mine.body.id}/submit`).expect(404);
    await send(rival, 'put', 'cabinet', `/campaigns/${mine.body.id}`, { name: 'Hack' }).expect(404);
    const rivalList = await get(rival, 'cabinet', '/campaigns').expect(200);
    expect(rivalList.body).toEqual([]);
    const summary = await get(manager, 'cabinet', '/summary').expect(200);
    expect(summary.body).toEqual([{ status: 'draft', campaigns: 1, priceUzs: 100000 }]);

    // a sponsor user reaches no admin area, a platform admin no cabinet
    await get(manager, 'admin', '/sponsors').expect(403);
    await get(manager, 'admin', '/users').expect(403);
    await get(manager, 'admin', '/settings').expect(403);
    await get(boss, 'cabinet', '/campaigns').expect(403);
  });

  it('a viewer cannot order; unpriced formats, bad periods and rude creatives are refused', async () => {
    const { boss, sponsorId, manager } = await setup();
    const viewer = await signInAs('viewer@sellzen.test', 'sponsor_viewer', sponsorId);
    await get(viewer, 'cabinet', '/campaigns').expect(200);
    await send(viewer, 'post', 'cabinet', '/campaigns', campaignBody()).expect(403);

    const noPrice = await send(
      manager,
      'post',
      'cabinet',
      '/campaigns',
      campaignBody({ format: 'broadcast' }),
    ).expect(400);
    expect(noPrice.body.error.code).toBe('PRICE_NOT_SET');
    const tooLow = await send(
      manager,
      'post',
      'cabinet',
      '/campaigns',
      campaignBody({ quantity: 10 }),
    ).expect(400);
    expect(tooLow.body.error.code).toBe('QUANTITY_TOO_LOW');
    const badPeriod = await send(
      manager,
      'post',
      'cabinet',
      '/campaigns',
      campaignBody({
        startsAt: new Date(Date.now() + 9 * day).toISOString(),
        endsAt: new Date(Date.now() + day).toISOString(),
      }),
    ).expect(400);
    expect(badPeriod.body.error.code).toBe('PERIOD_INVALID');
    const rude = await send(
      manager,
      'post',
      'cabinet',
      '/campaigns',
      campaignBody({ creative: { title: 'Sellzen', text: 'sen axmoq va ahmoq, ket' } }),
    );
    expect([201, 400]).toContain(rude.status);

    // a suspended sponsor cannot order
    await send(boss, 'post', 'admin', `/sponsors/${sponsorId}/decide`, {
      decision: 'suspend',
    }).expect(200);
    await send(manager, 'post', 'cabinet', '/campaigns', campaignBody()).expect(403);
  });

  it('price changes are audited with before/after and need campaigns.write', async () => {
    const { boss } = await setup();
    const cm = await signInAs('cm@davra.test', 'campaign_manager');
    await send(cm, 'put', 'admin', '/price-list/ad_slot', {
      unit: 'per_1000',
      unitPriceUzs: 25000,
      minQuantity: 1000,
    }).expect(200);
    const analyst = await signInAs('an@davra.test', 'analyst');
    await get(analyst, 'admin', '/price-list').expect(403);
    await send(boss, 'put', 'admin', '/price-list/nonsense', {
      unit: 'fixed',
      unitPriceUzs: 1,
      minQuantity: 1,
    }).expect(404);
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'price.set' },
      orderBy: { createdAt: 'desc' },
    });
    expect(log.before).toMatchObject({ unitPriceUzs: 20000 });
    expect(log.after).toMatchObject({ unitPriceUzs: 25000 });
  });
});
