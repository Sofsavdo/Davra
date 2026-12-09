import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { BotService } from '../src/modules/bot/bot.service';
import { GateService } from '../src/modules/gate/gate.service';
import { TasksRecheckService } from '../src/modules/tasks/tasks-recheck.service';
import { TasksService } from '../src/modules/tasks/tasks.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

interface Person {
  id: string;
  token: string;
  telegramId: number;
}

const DAY = 86_400_000;

describe('Tasks and the channel gate (TZ 3, 5.1, 6.5, 13.3.2, 13.1.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tasks: TasksService;
  let getChatMember: ReturnType<typeof vi.fn>;
  const http = () => request(app.getHttpServer());
  const auth = (p: Person) => ({ Authorization: `Bearer ${p.token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    tasks = app.get(TasksService);
    getChatMember = vi.fn();
    const api = app.get(BotService).bot.api as unknown as Record<string, unknown>;
    api.getChatMember = getChatMember;
    api.getMe = vi.fn().mockResolvedValue({ id: 42, is_bot: true, first_name: 'Davra' });
    api.getChat = vi.fn().mockResolvedValue({ id: -1001, type: 'channel', title: 'Davra' });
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

  /** The platform's own mandatory channel (the only kind of gate now). */
  const davraGate = async (channel = '@davra_uz', over: Record<string, unknown> = {}) => {
    const task = await prisma.sponsorTask.create({
      data: {
        kind: 'telegram_channel',
        channel,
        url: `https://t.me/${channel.slice(1)}`,
        titles: { uz: 'Davra kanali' },
        xp: 30,
        required: true,
        ...over,
      },
    });
    tasks.invalidate();
    return task;
  };

  const sponsorChannel = async (over: Record<string, unknown> = {}) => {
    const s = await sponsor();
    const task = await prisma.sponsorTask.create({
      data: {
        kind: 'telegram_channel',
        sponsorId: s.id,
        channel: '@sellzen_uz',
        url: 'https://t.me/sellzen_uz',
        titles: { uz: 'Sellzen kanali' },
        xp: 50,
        ...over,
      },
    });
    tasks.invalidate();
    return task;
  };

  const xpOf = async (userId: string) =>
    (await prisma.userLevel.findUnique({ where: { userId } }))?.xpTotal ?? 0;

  const create = (p: Person, surface = 'miniapp') =>
    http()
      .post('/api/v1/quizzes')
      .set(auth(p))
      .set('X-Davra-Surface', surface)
      .send({ questionCount: 10 });

  const gateCheck = (p: Person, taskId: string) =>
    http().post('/api/v1/gate/check').set(auth(p)).send({ taskId }).expect(200);

  describe('the mandatory Davra channel', () => {
    it('does nothing while the admin has not set one', async () => {
      const tg = await telegramUser(7001);
      // A sponsor channel is a task, never a gate.
      await sponsorChannel();
      const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
      expect(status.body).toEqual({ required: false, channels: [] });
      expect((await create(tg)).status).not.toBe(403);
    });

    it('never gates a guest or the web surface (13.1.2)', async () => {
      await davraGate();
      const web = await guest();
      const status = await http().get('/api/v1/gate/status').set(auth(web)).expect(200);
      expect(status.body.required).toBe(false);
      const tg = await telegramUser(7002);
      expect((await create(tg, 'web')).status).not.toBe(403);
    });

    it('blocks creating in the Mini App until the person joins, then grants the XP once', async () => {
      const task = await davraGate();
      const tg = await telegramUser(7003);
      const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
      expect(status.body.required).toBe(true);
      expect(status.body.channels).toEqual([
        {
          taskId: task.id,
          channel: '@davra_uz',
          url: 'https://t.me/davra_uz',
          titles: { uz: 'Davra kanali' },
          xp: 30,
          passed: false,
        },
      ]);

      const blocked = await create(tg);
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('GATE_REQUIRED');

      getChatMember.mockResolvedValue({ status: 'left' });
      expect((await gateCheck(tg, task.id)).body.passed).toBe(false);

      getChatMember.mockResolvedValue({ status: 'member' });
      expect((await gateCheck(tg, task.id)).body.passed).toBe(true);
      expect((await create(tg)).status).not.toBe(403);
      expect(await xpOf(tg.id)).toBe(30);
      // A second check grants nothing more.
      await gateCheck(tg, task.id);
      expect(await xpOf(tg.id)).toBe(30);
      const journal = await prisma.xpTransaction.findMany({ where: { userId: tg.id } });
      expect(journal).toMatchObject([
        { amount: 30, sourceType: 'sponsor_task', sourceId: task.id },
      ]);

      await app.get(GateService).markCreated(tg.id);
      const row = await prisma.taskCompletion.findFirstOrThrow({ where: { userId: tg.id } });
      expect(row.state).toBe('verified');
      expect(row.createdContentAt).not.toBeNull();
    });

    it('lets the person through when the check fails (fail-open) without XP, until a re-check sees them', async () => {
      const task = await davraGate();
      const tg = await telegramUser(7004);
      getChatMember.mockRejectedValue(new Error('ETIMEDOUT'));
      expect((await gateCheck(tg, task.id)).body.passed).toBe(true);
      expect((await prisma.taskCompletion.findFirstOrThrow()).state).toBe('skipped');
      expect((await create(tg)).status).not.toBe(403);
      expect(await xpOf(tg.id)).toBe(0);

      getChatMember.mockResolvedValue({ status: 'member' });
      await app.get(TasksRecheckService).run(new Date(Date.now() + 25 * 3600_000));
      expect((await prisma.taskCompletion.findFirstOrThrow()).state).toBe('verified');
      expect(await xpOf(tg.id)).toBe(30);
    });

    it('accepts a join request for a closed channel as passed, with XP only once membership is seen', async () => {
      const task = await davraGate('@closed_channel', { url: 'https://t.me/+AbCdEf123' });
      const tg = await telegramUser(7005);
      getChatMember.mockResolvedValue({ status: 'left' });
      await app.get(GateService).recordJoinRequest('Closed_Channel', 7005);
      expect((await gateCheck(tg, task.id)).body.passed).toBe(true);
      expect((await prisma.taskCompletion.findFirstOrThrow()).state).toBe('join_requested');
      expect(await xpOf(tg.id)).toBe(0);
    });

    it('caches a positive answer for 30 minutes and uses at most two channels', async () => {
      await davraGate('@one_channel');
      await davraGate('@two_channel');
      await davraGate('@three_channel');
      const tg = await telegramUser(7006);
      const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
      expect(status.body.channels).toHaveLength(2);

      getChatMember.mockResolvedValue({ status: 'member' });
      expect(await tasks.membership('@one_channel', 7006n, 'k1')).toBe('member');
      expect(await tasks.membership('@one_channel', 7006n, 'k1')).toBe('member');
      expect(getChatMember).toHaveBeenCalledTimes(1);
    });

    it('alerts the admins when more than 20% abandon after the gate', async () => {
      const task = await davraGate();
      const users = await Promise.all(
        Array.from({ length: 60 }, (_, i) =>
          prisma.user.create({ data: { publicId: `P${i}`.padEnd(10, 'x'), displayName: `U${i}` } }),
        ),
      );
      await prisma.taskCompletion.createMany({
        data: users.map((u, i) => ({
          taskId: task.id,
          userId: u.id,
          state: 'verified' as const,
          passedAt: new Date(Date.now() - 2 * DAY),
          // 40 of 60 created something, 20 did not: 33% abandoned
          createdContentAt: i < 40 ? new Date() : null,
        })),
      });
      const recheck = app.get(TasksRecheckService);
      expect(await recheck.abandonmentAlerts(new Date())).toBe(1);
      expect(await recheck.abandonmentAlerts(new Date())).toBe(0); // once a day
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'gate.abandonment_high' },
      });
      expect(log.targetId).toBe(task.id);
    });
  });

  describe('sponsor and Instagram tasks', () => {
    it('lists tasks; only a Telegram-verified person can do them', async () => {
      const task = await sponsorChannel();
      const web = await guest();
      const list = await http().get('/api/v1/sponsor-tasks').set(auth(web)).expect(200);
      expect(list.body).toMatchObject({
        telegramVerified: false,
        xpLeft: 50,
        tasks: [
          { id: task.id, kind: 'telegram_channel', sponsor: 'Sellzen', xp: 50, status: 'todo' },
        ],
      });
      const res = await http()
        .post(`/api/v1/sponsor-tasks/${task.id}/complete`)
        .set(auth(web))
        .expect(403);
      expect(res.body.error.code).toBe('TELEGRAM_REQUIRED');
    });

    it('grants a channel task XP once; leaving takes it back and coming back never grants it again', async () => {
      const task = await sponsorChannel();
      const tg = await telegramUser(7020);
      getChatMember.mockResolvedValue({ status: 'left' });
      const no = await http()
        .post(`/api/v1/sponsor-tasks/${task.id}/complete`)
        .set(auth(tg))
        .expect(200);
      expect(no.body).toEqual({ status: 'todo', xpGranted: 0 });

      getChatMember.mockResolvedValue({ status: 'member' });
      await tasks.membership('@sellzen_uz', 7020n); // no cache key: nothing remembered
      const yes = await http()
        .post(`/api/v1/sponsor-tasks/${task.id}/complete`)
        .set(auth(tg))
        .expect(200);
      expect(yes.body).toEqual({ status: 'done', xpGranted: 50 });
      expect(await xpOf(tg.id)).toBe(50);
      const list = await http().get('/api/v1/sponsor-tasks').set(auth(tg)).expect(200);
      expect(list.body).toMatchObject({ xpLeft: 0, tasks: [{ status: 'done' }] });

      // Left the channel: the 24 h re-check takes the XP back.
      getChatMember.mockResolvedValue({ status: 'left' });
      await app.get(TasksRecheckService).run(new Date(Date.now() + 25 * 3600_000));
      expect(await xpOf(tg.id)).toBe(0);
      const row = await prisma.taskCompletion.findFirstOrThrow({ where: { userId: tg.id } });
      expect(row).toMatchObject({ state: 'revoked', stillIn24: false });

      // Back in the channel: done again, but no second reward.
      getChatMember.mockResolvedValue({ status: 'member' });
      await app.get<Redis>(REDIS).flushdb();
      const again = await http()
        .post(`/api/v1/sponsor-tasks/${task.id}/complete`)
        .set(auth(tg))
        .expect(200);
      expect(again.body).toEqual({ status: 'done', xpGranted: 0 });
      expect(await xpOf(tg.id)).toBe(0);
      const journal = await prisma.xpTransaction.findMany({
        where: { userId: tg.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(journal.map((j) => j.amount)).toEqual([50, -50]);
    });

    it('re-checks after 24 h and 7 days and reports net subscribers to the campaign', async () => {
      const s = await sponsor();
      const campaign = await prisma.campaign.create({
        data: {
          sponsorId: s.id,
          format: 'channel_gate',
          name: 'Sellzen channel',
          status: 'active',
          quantity: 100,
          unit: 'per_action',
          priceUzs: 1000,
          startsAt: new Date(Date.now() - 3600_000),
          endsAt: new Date(Date.now() + 30 * DAY),
          createdBy: s.id,
        },
      });
      const task = await prisma.sponsorTask.create({
        data: {
          kind: 'telegram_channel',
          sponsorId: s.id,
          campaignId: campaign.id,
          channel: '@sellzen_uz',
          url: 'https://t.me/sellzen_uz',
          titles: { uz: 'Sellzen' },
          xp: 50,
        },
      });
      tasks.invalidate();
      getChatMember.mockResolvedValue({ status: 'member' });
      for (const id of [7030, 7031]) {
        const p = await telegramUser(id);
        await http().post(`/api/v1/sponsor-tasks/${task.id}/complete`).set(auth(p)).expect(200);
      }
      const recheck = app.get(TasksRecheckService);
      getChatMember.mockImplementation((_chat: string, id: number) =>
        Promise.resolve({ status: id === 7031 ? 'left' : 'member' }),
      );
      await recheck.run(new Date(Date.now() + 25 * 3600_000));
      await recheck.run(new Date(Date.now() + 8 * DAY));
      expect(await app.get(GateService).report(campaign.id)).toMatchObject({
        passed: 2,
        verified: 1,
        revoked: 1,
        after24h: { stayed: 1, left: 1 },
        after7d: { stayed: 1, left: 1 },
        netSubscribers: 1,
      });
    });

    it('does not count a failed re-check as a departure', async () => {
      const task = await sponsorChannel();
      getChatMember.mockResolvedValue({ status: 'member' });
      const tg = await telegramUser(7040);
      await http().post(`/api/v1/sponsor-tasks/${task.id}/complete`).set(auth(tg)).expect(200);
      getChatMember.mockRejectedValue(new Error('429'));
      await app.get(TasksRecheckService).run(new Date(Date.now() + 2 * DAY));
      const row = await prisma.taskCompletion.findFirstOrThrow({ where: { userId: tg.id } });
      expect(row).toMatchObject({ state: 'verified', stillIn24: null });
      expect(await xpOf(tg.id)).toBe(50);
    });

    it('switches a task off and finishes its campaign when the limit is reached', async () => {
      const task = await sponsorChannel({ maxCompletions: 2 });
      getChatMember.mockResolvedValue({ status: 'member' });
      for (const id of [7050, 7051]) {
        const p = await telegramUser(id);
        await http().post(`/api/v1/sponsor-tasks/${task.id}/complete`).set(auth(p)).expect(200);
      }
      expect((await prisma.sponsorTask.findUniqueOrThrow({ where: { id: task.id } })).active).toBe(
        false,
      );
      const late = await telegramUser(7052);
      const list = await http().get('/api/v1/sponsor-tasks').set(auth(late)).expect(200);
      expect(list.body.tasks).toEqual([]);
    });

    it('an Instagram task needs the page opened first and grants its XP once', async () => {
      const task = await prisma.sponsorTask.create({
        data: {
          kind: 'instagram',
          url: 'https://instagram.com/davra.uz',
          titles: { uz: 'Instagram' },
          xp: 10,
        },
      });
      tasks.invalidate();
      const tg = await telegramUser(7060);
      const early = await http()
        .post(`/api/v1/sponsor-tasks/${task.id}/complete`)
        .set(auth(tg))
        .expect(409);
      expect(early.body.error.code).toBe('TASK_NOT_OPENED');
      await http().post(`/api/v1/sponsor-tasks/${task.id}/open`).set(auth(tg)).expect(200);
      const tooSoon = await http()
        .post(`/api/v1/sponsor-tasks/${task.id}/complete`)
        .set(auth(tg))
        .expect(409);
      expect(tooSoon.body.error.code).toBe('TASK_TOO_SOON');
      const done = await tasks.complete(tg.id, task.id, new Date(Date.now() + 10_000));
      expect(done).toEqual({ status: 'done', xpGranted: 10 });
      expect(await tasks.complete(tg.id, task.id, new Date(Date.now() + 20_000))).toEqual({
        status: 'done',
        xpGranted: 0,
      });
      expect(await xpOf(tg.id)).toBe(10);
    });
  });

  describe('admin', () => {
    const signIn = async () => {
      await seedAdmin(prisma);
      const role = await prisma.role.findUniqueOrThrow({ where: { code: 'super_admin' } });
      const email = 'tasks-admin@davra.test';
      await prisma.adminUser.create({
        data: {
          email,
          displayName: 'Tasks',
          passwordHash: await hashPassword('Test-Password-123'),
          roles: { create: [{ roleId: role.id }] },
        },
      });
      const first = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email, password: 'Test-Password-123' })
        .expect(200);
      const redis = app.get<Redis>(REDIS);
      const keys = await redis.keys('admin:totp:*');
      if (keys.length > 0) await redis.del(...keys);
      const verified = await http()
        .post('/api/v1/admin/auth/verify')
        .send({
          challenge: first.body.challenge,
          code: generateSync({ secret: first.body.enroll.secret as string }),
        })
        .expect(200);
      return (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    };

    it('creates the mandatory Davra channel, refuses a mandatory sponsor or Instagram task, and checks the bot', async () => {
      const cookie = await signIn();
      const s = await sponsor();
      const base = {
        titles: { uz: 'Davra kanali', ru: 'Канал', en: 'Channel' },
        xp: 30,
        active: true,
      };
      const made = await http()
        .post('/api/v1/admin/tasks')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({ ...base, kind: 'telegram_channel', channel: '@Davra_UZ', required: true })
        .expect(201);
      expect(made.body).toMatchObject({
        channel: '@davra_uz',
        url: 'https://t.me/davra_uz',
        required: true,
      });

      const sponsorRequired = await http()
        .post('/api/v1/admin/tasks')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({
          ...base,
          kind: 'telegram_channel',
          channel: '@sellzen_uz',
          sponsorId: s.id,
          required: true,
        })
        .expect(400);
      expect(sponsorRequired.body.error.code).toBe('TASK_REQUIRED');
      const igRequired = await http()
        .post('/api/v1/admin/tasks')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({ ...base, kind: 'instagram', url: 'https://instagram.com/sellzen', required: true })
        .expect(400);
      expect(igRequired.body.error.code).toBe('TASK_REQUIRED');

      const list = await http().get('/api/v1/admin/tasks').set('Cookie', cookie).expect(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0]).toMatchObject({ running: true, stats: null });

      getChatMember.mockResolvedValue({ status: 'member' });
      const notAdmin = await http()
        .post('/api/v1/admin/tasks/bot-check')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({ channel: '@davra_uz' })
        .expect(200);
      expect(notAdmin.body).toMatchObject({ ok: false, status: 'member', title: 'Davra' });
      getChatMember.mockResolvedValue({ status: 'administrator' });
      const ok = await http()
        .post('/api/v1/admin/tasks/bot-check')
        .set('Cookie', cookie)
        .set('X-Davra-Admin', '1')
        .send({ channel: '@davra_uz' })
        .expect(200);
      expect(ok.body.ok).toBe(true);

      // A mandatory channel shows up as the gate right away on this instance.
      const tg = await telegramUser(7070);
      const status = await http().get('/api/v1/gate/status').set(auth(tg)).expect(200);
      expect(status.body.required).toBe(true);
    });
  });
});
