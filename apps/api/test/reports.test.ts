import { type INestApplication } from '@nestjs/common';
import ExcelJS from 'exceljs';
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

describe('Prize, ad and finance reports (TZ 11.2)', () => {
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

  const seed = async () => {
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
        limitMode: 'manual',
        dailyMax: 5,
        inventory: { create: { total: 4, remaining: 2 } },
      },
    });
    const batch = await prisma.voucherBatch.create({
      data: {
        prizeId: prize.id,
        filename: 't.csv',

        imported: 4,
        duplicates: 0,
        invalid: 0,
      },
    });
    const user = await prisma.user.create({
      data: { publicId: 'rp000001', displayName: 'W', isTelegramVerified: true },
    });
    const v = (status: 'available' | 'delivered' | 'redeemed', n: number) =>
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
    await v('available', 1);
    await v('available', 2);
    await v('delivered', 3);
    const used = await v('redeemed', 4);
    await prisma.voucherEvent.create({
      data: { voucherId: used.id, toStatus: 'redeemed', actorType: 'webhook' },
    });
    const campaign = await prisma.campaign.create({
      data: {
        sponsorId: sponsor.id,
        format: 'ad_slot',
        name: 'Banner',
        status: 'active',
        quantity: 1000,
        unit: 'per_action',
        priceUzs: 500_000,
        startsAt: new Date(Date.now() - 86_400_000),
        endsAt: new Date(Date.now() + 86_400_000),
        createdBy: '00000000-0000-4000-8000-000000000000',
      },
    });
    await prisma.adStat.create({
      data: { campaignId: campaign.id, day: new Date(), impressions: 200, clicks: 10 },
    });
    const invoice = await prisma.invoice.create({
      data: {
        number: 'INV-2026-000001',
        sponsorId: sponsor.id,
        campaignId: campaign.id,
        amountUzs: 1_000_000,
        dueAt: new Date(Date.now() + 86_400_000),
      },
    });
    await prisma.payment.create({
      data: { invoiceId: invoice.id, amountUzs: 400_000, method: 'cash', receivedAt: new Date() },
    });
  };

  it('prize report counts stock, given and used, and charts per day', async () => {
    await seed();
    const cookie = await signIn('prize_manager');
    const res = await http()
      .get('/api/v1/admin/reports/prizes?days=7')
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.rows[0]).toMatchObject({
      prize: 'Starter',
      stock: 2,
      handed: 1,
      redeemed: 1,
      usedRate: 50,
    });
    expect(res.body.chart.labels).toHaveLength(7);
    const given = res.body.chart.series.find((s: { key: string }) => s.key === 'given');
    expect(given.values.reduce((a: number, b: number) => a + b, 0)).toBe(2);
  });

  it('ad report shows shown, clicked and click share', async () => {
    await seed();
    const cookie = await signIn('analyst');
    const res = await http()
      .get('/api/v1/admin/reports/ads?days=7')
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.rows[0]).toMatchObject({
      campaign: 'Banner',
      impressions: 200,
      clicks: 10,
      ctr: 5,
    });
    expect(res.body.totals).toMatchObject({ impressions: 200, clicks: 10 });
  });

  it('finance report shows invoiced, paid and debt per sponsor', async () => {
    await seed();
    const cookie = await signIn('super_admin');
    const res = await http()
      .get('/api/v1/admin/reports/finance?days=30')
      .set('Cookie', cookie)
      .expect(200);
    expect(res.body.rows[0]).toMatchObject({
      sponsor: 'Sellzen',
      invoiced: 1_000_000,
      paid: 400_000,
      debt: 600_000,
    });
  });

  it('downloads a real Excel file with plain-language headers and a totals row', async () => {
    await seed();
    const cookie = await signIn('prize_manager');
    const res = await http()
      .get('/api/v1/admin/reports/prizes/export.xlsx?lang=uz')
      .set('Cookie', cookie)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as ArrayBuffer);
    const ws = wb.worksheets[0]!;
    expect(ws.getRow(1).getCell(1).value).toBe('Sovrin');
    expect(ws.getRow(2).getCell(1).value).toBe('Starter');
    expect(ws.getRow(3).getCell(1).value).toBe('Jami');
  });

  it('moderation, question quality, levels, regions and growth reports read real data', async () => {
    const reporter = await prisma.user.create({
      data: {
        publicId: 'rp000002',
        displayName: 'R',
        regionCode: 'tashkent',
        signupSrc: 'instagram',
      },
    });
    await prisma.report.create({
      data: { reporterId: reporter.id, targetType: 'letter', targetId: 'x1', reason: 'spam' },
    });
    await prisma.userLevel.create({ data: { userId: reporter.id, xpTotal: 150, level: 2 } });
    await prisma.bizQuestion.create({
      data: {
        groupKey: 'q1',
        lang: 'uz',
        section: 'food',
        text: 'Pizza yoki osh?',
        options: [],
        friendAnswers: 40,
        friendCorrect: 38,
      },
    });
    const cookie = await signIn('super_admin');
    const get = (kind: string) =>
      http().get(`/api/v1/admin/reports/${kind}?days=7`).set('Cookie', cookie).expect(200);

    expect((await get('moderation')).body.rows[0]).toMatchObject({
      reason: 'spam',
      reports: 1,
      targets: 1,
    });
    expect((await get('quality')).body.rows[0]).toMatchObject({
      answers: 40,
      correctRate: 95,
      flag: 'easy',
    });
    expect((await get('levels')).body.rows[0]).toMatchObject({ level: 2, users: 1, share: 100 });
    expect((await get('regions')).body.rows[0]).toMatchObject({
      region: 'tashkent',
      users: 1,
      newUsers: 1,
    });
    const growth = (await get('growth')).body;
    expect(growth.rows[0]).toMatchObject({ source: 'instagram', users: 1 });
    expect(growth.chart.series[0].values.reduce((a: number, b: number) => a + b, 0)).toBe(1);
    expect((await get('quality')).body.chart).toBeNull();
  });

  it('ad network impact compares the two test groups of players old enough to have come back', async () => {
    const old = new Date(Date.now() - 3 * 86_400_000);
    const mk = (id: string, grp: string | null, back: boolean) =>
      prisma.user.create({
        data: {
          publicId: id,
          displayName: id,
          adGroup: grp,
          createdAt: old,
          lastActiveAt: back ? new Date() : old,
        },
      });
    await mk('ad000001', 'network', true);
    await mk('ad000002', 'network', false);
    await mk('ad000003', 'control', true);
    await mk('ad000004', null, true);
    await prisma.user.create({
      data: { publicId: 'ad000005', displayName: 'new', adGroup: 'control' },
    });
    const cookie = await signIn('super_admin');
    const out = (
      await http().get('/api/v1/admin/reports/adimpact?days=30').set('Cookie', cookie).expect(200)
    ).body;
    expect(out.rows).toEqual([
      expect.objectContaining({ group: 'network', users: 2, returned: 1, returnRate: 50 }),
      expect.objectContaining({ group: 'control', users: 1, returned: 1, returnRate: 100 }),
    ]);
    expect(out.totals).toMatchObject({ users: 3, returnRateGap: -50, enough: 0 });
    expect(out.chart).toBeNull();
  });

  it('viral loop report follows answer -> letter and answer -> own test, plus the north star', async () => {
    const mk = (n: string) =>
      prisma.user.create({ data: { publicId: `vr${n}000001`.slice(0, 10), displayName: `U${n}` } });
    const [author, f1, f2, f3] = [await mk('a'), await mk('b'), await mk('c'), await mk('d')];
    const quiz = await prisma.quiz.create({
      data: {
        publicId: 'vq00000001',
        authorId: author.id,
        lang: 'uz',
        questionCount: 10,
        status: 'published',
        publishedAt: new Date(Date.now() - 3_600_000),
      },
    });
    for (const f of [f1, f2, f3]) {
      await prisma.quizAnswer.create({
        data: { quizId: quiz.id, userId: f.id, choices: [0], score: 5 },
      });
    }
    // f1 then writes to the author and makes their own test; f2 only writes; f3 does neither.
    const box = await prisma.letterBox.create({
      data: { ownerId: author.id, publicId: 'vb00000001' },
    });
    for (const f of [f1, f2]) {
      await prisma.letter.create({
        data: { boxId: box.id, authorId: f.id, anonymous: true, body: 'hi there', bodyHash: f.id },
      });
    }
    await prisma.quiz.create({
      data: {
        publicId: 'vq00000002',
        authorId: f1.id,
        lang: 'uz',
        questionCount: 10,
        status: 'published',
        publishedAt: new Date(),
      },
    });
    const cookie = await signIn('super_admin');
    const out = (
      await http().get('/api/v1/admin/reports/viral?days=7').set('Cookie', cookie).expect(200)
    ).body;
    const row = (step: string) => out.rows.find((r: { step: string }) => r.step === step);
    expect(row('quizzes').people).toBe(2);
    expect(row('answerers').people).toBe(3);
    expect(row('letterAfter')).toMatchObject({ people: 2, rate: 66.7 });
    expect(row('createAfter')).toMatchObject({ people: 1, rate: 33.3 });
    expect(row('northStar').people).toBe(1);
    expect(out.chart.series.map((x: { key: string }) => x.key)).toEqual([
      'answers',
      'letters',
      'newQuizzes',
    ]);
  });

  it('refuses a report the person has no permission for, and strangers', async () => {
    const cookie = await signIn('analyst');
    await http().get('/api/v1/admin/reports/prizes').set('Cookie', cookie).expect(403);
    await http().get('/api/v1/admin/reports/finance').set('Cookie', cookie).expect(403);
    await http().get('/api/v1/admin/reports/nope').set('Cookie', cookie).expect(400);
    await http().get('/api/v1/admin/reports/ads').expect(401);
  });
});
