import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotService } from '../src/modules/bot/bot.service';
import { GateRecheckService } from '../src/modules/gate/gate-recheck.service';
import { GateService } from '../src/modules/gate/gate.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

interface Person {
  id: string;
  token: string;
  telegramId: number;
}

describe('Channel gate (TZ 5.1, 13.3.2, 13.1.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let getChatMember: ReturnType<typeof vi.fn>;
  const http = () => request(app.getHttpServer());
  const auth = (p: Person) => ({ Authorization: `Bearer ${p.token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    getChatMember = vi.fn();
    (app.get(BotService).bot.api as unknown as { getChatMember: unknown }).getChatMember =
      getChatMember;
  });
  beforeEach(async () => {
    await resetState(app);
    getChatMember.mockReset();
  });
  afterAll(() => app.close());

  const telegramUser = async (telegramId: number): Promise<Person> => {
    const res = await http()
      .post('/api/v1/auth/telegram')
      .send({
        initData: signInitData(TEST_BOT_TOKEN, {
          user: { id: telegramId, first_name: `User${telegramId}`, language_code: 'uz' },
        }),
        deviceId: randomUUID(),
      })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken, telegramId };
  };

  const guest = async (): Promise<Person> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name: 'Guest', acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken, telegramId: 0 };
  };

  /** An approved sponsor with an active gate campaign for a channel. */
  const gateCampaign = async (channel: string, quantity = 100) => {
    const sponsor = await prisma.sponsor.create({
      data: {
        name: `S${channel}`,
        contactName: 'A',
        phone: '+998901234567',
        email: `${channel.slice(1)}@x.test`,
        status: 'approved',
      },
    });
    return prisma.campaign.create({
      data: {
        sponsorId: sponsor.id,
        format: 'channel_gate',
        name: `Gate ${channel}`,
        status: 'active',
        quantity,
        unit: 'per_action',
        priceUzs: 1000,
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 7 * 86_400_000),
        creative: { title: 'T', text: 'Text', channel },
        createdBy: sponsor.id,
        paidAt: new Date(),
      },
    });
  };

  const create = (p: Person, surface = 'miniapp') =>
    http()
      .post('/api/v1/quizzes')
      .set(auth(p))
      .set('X-Davra-Surface', surface)
      .send({ questionCount: 10 });

  it('does nothing without an active gate', async () => {
    const tg = await telegramUser(7001);
    const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
    expect(status.body).toEqual({ required: false, channels: [] });
  });

  it('never gates a guest or the web surface, and never the friend quiz flow (13.1.2)', async () => {
    await gateCampaign('@sellzen_uz');
    const web = await guest();
    const status = await http().get('/api/v1/gate/status').set(auth(web)).expect(200);
    expect(status.body.required).toBe(false);
    const tg = await telegramUser(7002);
    // Without the Mini App surface header the API does not enforce the gate, so a guest or a web
    // session is never stopped before creating (the gate belongs to the Mini App only).
    const res = await create(tg, 'web');
    expect(res.status).not.toBe(403);
  });

  it('blocks creating in the Mini App until the person is subscribed, then lets them through', async () => {
    const campaign = await gateCampaign('@sellzen_uz');
    const tg = await telegramUser(7003);
    const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
    expect(status.body.required).toBe(true);
    expect(status.body.channels).toEqual([
      { campaignId: campaign.id, channel: '@sellzen_uz', passed: false },
    ]);

    const blocked = await create(tg);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('GATE_REQUIRED');

    getChatMember.mockResolvedValue({ status: 'left' });
    const no = await http()
      .post('/api/v1/gate/check')
      .set(auth(tg))
      .send({ campaignId: campaign.id })
      .expect(200);
    expect(no.body.passed).toBe(false);

    getChatMember.mockResolvedValue({ status: 'member' });
    const yes = await http()
      .post('/api/v1/gate/check')
      .set(auth(tg))
      .send({ campaignId: campaign.id })
      .expect(200);
    expect(yes.body.passed).toBe(true);
    expect((await create(tg)).status).not.toBe(403);
    const row = await prisma.channelSubscription.findFirstOrThrow({ where: { userId: tg.id } });
    expect(row.state).toBe('verified');
    await app.get(GateService).markCreated(tg.id);
    const after = await prisma.channelSubscription.findFirstOrThrow({ where: { userId: tg.id } });
    expect(after.createdContentAt).not.toBeNull();
  });

  it('lets the person through when the check itself fails (fail-open) but does not bill it', async () => {
    const campaign = await gateCampaign('@sellzen_uz');
    const tg = await telegramUser(7004);
    getChatMember.mockRejectedValue(new Error('ETIMEDOUT'));
    const res = await http()
      .post('/api/v1/gate/check')
      .set(auth(tg))
      .send({ campaignId: campaign.id })
      .expect(200);
    expect(res.body.passed).toBe(true);
    const row = await prisma.channelSubscription.findFirstOrThrow({ where: { userId: tg.id } });
    expect(row.state).toBe('skipped');
    expect((await create(tg)).status).not.toBe(403);
  });

  it('accepts a join request for a closed channel as passed', async () => {
    const campaign = await gateCampaign('@closed_channel');
    const tg = await telegramUser(7005);
    getChatMember.mockResolvedValue({ status: 'left' });
    await app.get(GateService).recordJoinRequest('Closed_Channel', 7005);
    const res = await http()
      .post('/api/v1/gate/check')
      .set(auth(tg))
      .send({ campaignId: campaign.id })
      .expect(200);
    expect(res.body.passed).toBe(true);
    const row = await prisma.channelSubscription.findFirstOrThrow({ where: { userId: tg.id } });
    expect(row.state).toBe('join_requested');
  });

  it('caches a positive answer for 30 minutes and uses at most two channels', async () => {
    await gateCampaign('@one_channel');
    await gateCampaign('@two_channel');
    await gateCampaign('@three_channel');
    const tg = await telegramUser(7006);
    const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
    expect(status.body.channels).toHaveLength(2);

    const gate = app.get(GateService);
    getChatMember.mockResolvedValue({ status: 'member' });
    expect(await gate.membership('@one_channel', 7006n, 'k1')).toBe('member');
    expect(await gate.membership('@one_channel', 7006n, 'k1')).toBe('member');
    expect(getChatMember).toHaveBeenCalledTimes(1);
  });

  it('switches the gate off when the subscriber limit is reached', async () => {
    const campaign = await gateCampaign('@small_channel', 2);
    getChatMember.mockResolvedValue({ status: 'member' });
    for (const id of [7010, 7011]) {
      const tg = await telegramUser(id);
      await http()
        .post('/api/v1/gate/check')
        .set(auth(tg))
        .send({ campaignId: campaign.id })
        .expect(200);
    }
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id: campaign.id } })).status).toBe(
      'finished',
    );
    const late = await telegramUser(7012);
    const status = await http().get('/api/v1/gate/status').set(auth(late)).expect(200);
    expect(status.body.required).toBe(false);
  });

  it('re-checks after 24 h and 7 days and reports net subscribers', async () => {
    const campaign = await gateCampaign('@sellzen_uz');
    getChatMember.mockResolvedValue({ status: 'member' });
    const people = [await telegramUser(7020), await telegramUser(7021)];
    for (const p of people) {
      await http()
        .post('/api/v1/gate/check')
        .set(auth(p))
        .send({ campaignId: campaign.id })
        .expect(200);
    }
    const recheck = app.get(GateRecheckService);
    const day = 86_400_000;
    // 25 hours later one of them has left
    getChatMember.mockImplementation((_chat: string, id: number) =>
      Promise.resolve({ status: id === 7021 ? 'left' : 'member' }),
    );
    await recheck.run(new Date(Date.now() + 25 * 3600_000));
    // 8 days later the same person is still out
    await recheck.run(new Date(Date.now() + 8 * day));
    const report = await app.get(GateService).report(campaign.id);
    expect(report).toMatchObject({
      passed: 2,
      verified: 2,
      after24h: { stayed: 1, left: 1 },
      after7d: { stayed: 1, left: 1 },
      netSubscribers: 1,
    });
  });

  it('does not count a failed re-check as a departure', async () => {
    const campaign = await gateCampaign('@sellzen_uz');
    getChatMember.mockResolvedValue({ status: 'member' });
    const tg = await telegramUser(7030);
    await http()
      .post('/api/v1/gate/check')
      .set(auth(tg))
      .send({ campaignId: campaign.id })
      .expect(200);
    getChatMember.mockRejectedValue(new Error('429'));
    await app.get(GateRecheckService).run(new Date(Date.now() + 2 * 86_400_000));
    const row = await prisma.channelSubscription.findFirstOrThrow({ where: { userId: tg.id } });
    expect(row.stillIn24).toBeNull();
  });

  it('alerts the admins when more than 20% abandon after the gate', async () => {
    const campaign = await gateCampaign('@sellzen_uz', 1000);
    const users = await Promise.all(
      Array.from({ length: 60 }, (_, i) =>
        prisma.user.create({ data: { publicId: `P${i}`.padEnd(10, 'x'), displayName: `U${i}` } }),
      ),
    );
    await prisma.channelSubscription.createMany({
      data: users.map((u, i) => ({
        campaignId: campaign.id,
        userId: u.id,
        channel: '@sellzen_uz',
        state: 'verified' as const,
        passedAt: new Date(Date.now() - 2 * 86_400_000),
        // 40 of 60 created something, 20 did not: 33% abandoned
        createdContentAt: i < 40 ? new Date() : null,
      })),
    });
    const recheck = app.get(GateRecheckService);
    expect(await recheck.abandonmentAlerts(new Date())).toBe(1);
    expect(await recheck.abandonmentAlerts(new Date())).toBe(0); // once a day
    const log = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'gate.abandonment_high' },
    });
    expect(log.targetId).toBe(campaign.id);
  });
});
