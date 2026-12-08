import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { FinanceService } from '../src/modules/finance/finance.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';
interface Staff {
  cookie: string;
  secret: string;
}

describe('Finance: invoices, manual payments, debt (TZ 5.3, 8.2.10)', () => {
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

  const signInAs = async (email: string, roleCode: string, sponsorId?: string): Promise<Staff> => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    await prisma.adminUser.create({
      data: {
        email,
        displayName: roleCode,
        passwordHash: await hashPassword(PASSWORD),
        sponsorId,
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
  const post = (s: Staff, path: string, body?: object, totp?: string) => {
    let r = http()
      .post(`/api/v1/admin/finance${path}`)
      .set('Cookie', s.cookie)
      .set('X-Davra-Admin', '1');
    if (totp) r = r.set('X-Admin-Totp', totp);
    return body ? r.send(body) : r;
  };
  const get = (s: Staff, path: string, base = 'admin/finance') =>
    http().get(`/api/v1/${base}${path}`).set('Cookie', s.cookie);

  const campaign = async (
    name: string,
    status: 'approved' | 'draft' = 'approved',
    price = 100_000,
  ) => {
    const sponsor = await prisma.sponsor.create({
      data: {
        name,
        contactName: 'A',
        phone: '+998901234567',
        email: `${name}@x.test`,
        status: 'approved',
      },
    });
    const c = await prisma.campaign.create({
      data: {
        sponsorId: sponsor.id,
        format: 'ad_slot',
        name: `${name} campaign`,
        status,
        quantity: 5000,
        unit: 'per_1000',
        priceUzs: price,
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 86_400_000),
        createdBy: sponsor.id,
      },
    });
    return { sponsor, c };
  };

  it('issues one numbered invoice per approved campaign', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const { c } = await campaign('Sellzen');
    const draft = await campaign('Draft', 'draft');
    const issued = await post(boss, '/invoices', { campaignId: c.id }).expect(201);
    expect(issued.body.number).toMatch(/^INV-\d{4}-\d{6}$/);
    await post(boss, '/invoices', { campaignId: c.id }).expect(409);
    await post(boss, '/invoices', { campaignId: draft.c.id }).expect(409);
    const list = await get(boss, '/invoices').expect(200);
    expect(list.body.items[0]).toMatchObject({
      amountUzs: 100_000,
      balanceUzs: 100_000,
      status: 'issued',
    });
  });

  it('payments need 2FA, cannot overpay, and the last one pays the invoice and the campaign', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const { c } = await campaign('Sellzen');
    const inv = (await post(boss, '/invoices', { campaignId: c.id }).expect(201)).body.id as string;

    await post(boss, `/invoices/${inv}/payments`, {
      amountUzs: 40_000,
      method: 'bank_transfer',
    }).expect(403);
    const part = await post(
      boss,
      `/invoices/${inv}/payments`,
      { amountUzs: 40_000, method: 'bank_transfer', reference: 'PP-1' },
      await code(boss),
    ).expect(200);
    expect(part.body.invoiceStatus).toBe('issued');
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).paidAt).toBeNull();

    const over = await post(
      boss,
      `/invoices/${inv}/payments`,
      { amountUzs: 70_000, method: 'cash' },
      await code(boss),
    ).expect(400);
    expect(over.body.error.code).toBe('OVERPAYMENT');

    const last = await post(
      boss,
      `/invoices/${inv}/payments`,
      { amountUzs: 60_000, method: 'cash' },
      await code(boss),
    ).expect(200);
    expect(last.body.invoiceStatus).toBe('paid');
    expect(
      (await prisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).paidAt,
    ).not.toBeNull();
    const events = await prisma.campaignEvent.findMany({
      where: { campaignId: c.id, action: 'paid' },
    });
    expect(events).toHaveLength(1);
    await post(
      boss,
      `/invoices/${inv}/payments`,
      { amountUzs: 1, method: 'cash' },
      await code(boss),
    ).expect(409);

    const audit = await prisma.auditLog.findMany({ where: { action: 'payment.record' } });
    expect(audit).toHaveLength(2);
  });

  it('a repeated payment with the same idempotency key is recorded once', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const { c } = await campaign('Sellzen');
    const inv = (await post(boss, '/invoices', { campaignId: c.id }).expect(201)).body.id as string;
    const body = { amountUzs: 30_000, method: 'bank_transfer', idempotencyKey: 'pay-001' };
    await post(boss, `/invoices/${inv}/payments`, body, await code(boss)).expect(200);
    await post(boss, `/invoices/${inv}/payments`, body, await code(boss)).expect(200);
    expect(await prisma.payment.count()).toBe(1);
  });

  it('two payments at the same time cannot overpay an invoice', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const { c } = await campaign('Sellzen');
    const inv = (await post(boss, '/invoices', { campaignId: c.id }).expect(201)).body.id as string;
    const finance = app.get(FinanceService);
    const results = await Promise.allSettled(
      [1, 2].map(() => finance.recordPayment(inv, { amountUzs: 100_000, method: 'cash' }, null)),
    );
    const total = (await prisma.payment.aggregate({ _sum: { amountUzs: true } }))._sum.amountUzs;
    expect(total).toBe(100_000);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('the payment journal is append-only at the database level', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const { c } = await campaign('Sellzen');
    const inv = (await post(boss, '/invoices', { campaignId: c.id }).expect(201)).body.id as string;
    await post(
      boss,
      `/invoices/${inv}/payments`,
      { amountUzs: 10_000, method: 'cash' },
      await code(boss),
    ).expect(200);
    await expect(prisma.$executeRaw`UPDATE payments SET amount_uzs = 1`).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.$executeRaw`DELETE FROM payments`).rejects.toThrow(/append-only/);
  });

  it('only an unpaid invoice can be cancelled, and then a new one may be issued', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const { c } = await campaign('Sellzen');
    const inv = (await post(boss, '/invoices', { campaignId: c.id }).expect(201)).body.id as string;
    await post(boss, `/invoices/${inv}/cancel`).expect(200);
    const again = (await post(boss, '/invoices', { campaignId: c.id }).expect(201)).body
      .id as string;
    await post(
      boss,
      `/invoices/${again}/payments`,
      { amountUzs: 1_000, method: 'cash' },
      await code(boss),
    ).expect(200);
    await post(boss, `/invoices/${again}/cancel`).expect(409);
  });

  it('shows debt and overdue per sponsor and exports CSV', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const a = await campaign('Alpha', 'approved', 200_000);
    const b = await campaign('Beta', 'approved', 50_000);
    const ia = (
      await post(boss, '/invoices', {
        campaignId: a.c.id,
        dueAt: new Date(Date.now() - 86_400_000).toISOString(),
      }).expect(201)
    ).body.id as string;
    await post(boss, '/invoices', { campaignId: b.c.id }).expect(201);
    await post(
      boss,
      `/invoices/${ia}/payments`,
      { amountUzs: 50_000, method: 'bank_transfer' },
      await code(boss),
    ).expect(200);

    const summary = (await get(boss, '/summary').expect(200)).body;
    expect(summary.totals).toEqual({
      invoicedUzs: 250_000,
      paidUzs: 50_000,
      debtUzs: 200_000,
      overdueUzs: 150_000,
    });
    expect(summary.sponsors[0]).toMatchObject({
      sponsorName: 'Alpha',
      debtUzs: 150_000,
      overdueUzs: 150_000,
    });

    const csv = await get(boss, '/export.csv?kind=invoices').expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('INV-');
    expect(csv.text).toContain('Alpha');
    const pay = await get(boss, '/export.csv?kind=payments').expect(200);
    expect(pay.text).toContain('50000');
    const revenue = (await get(boss, '/revenue').expect(200)).body.items;
    expect(revenue).toHaveLength(2);
  });

  it('a sponsor sees only their own invoices; a moderator cannot see finance', async () => {
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const a = await campaign('Alpha');
    const b = await campaign('Beta');
    await post(boss, '/invoices', { campaignId: a.c.id }).expect(201);
    await post(boss, '/invoices', { campaignId: b.c.id }).expect(201);
    const manager = await signInAs('m@alpha.test', 'sponsor_manager', a.sponsor.id);
    const own = (await get(manager, '/invoices', 'cabinet').expect(200)).body.items;
    expect(own).toHaveLength(1);
    expect(own[0].sponsorName).toBe('Alpha');
    await get(manager, '/invoices').expect(403); // admin finance is closed to sponsors
    const mod = await signInAs('mod@davra.test', 'moderator');
    await get(mod, '/invoices').expect(403);
  });
});
