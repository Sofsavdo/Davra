import { type INestApplication } from '@nestjs/common';
import { GrammyError } from 'grammy';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { BroadcastEngineService } from '../src/modules/broadcast/broadcast-engine.service';
import { BotService } from '../src/modules/bot/bot.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

describe('Broadcast center (TZ 5.2, 13.3.3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  let engine: BroadcastEngineService;
  let sendMessage: ReturnType<typeof vi.fn>;
  const http = () => request(app.getHttpServer());
  let counter = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    engine = app.get(BroadcastEngineService);
    sendMessage = vi.fn();
    const api = app.get(BotService).bot.api as unknown as Record<string, unknown>;
    api.sendMessage = sendMessage;
    api.sendPhoto = sendMessage;
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
    app.get(SettingsService).invalidate();
    sendMessage.mockReset();
    sendMessage.mockResolvedValue({});
  });
  afterAll(() => app.close());

  /** A reachable Telegram user (started the bot). */
  const person = async (
    over: { lang?: string; regionCode?: string; ageGroup?: string; blocked?: boolean } = {},
  ) => {
    counter += 1;
    const user = await prisma.user.create({
      data: {
        publicId: `bc${String(counter).padStart(6, '0')}`,
        displayName: `U${counter}`,
        lang: over.lang ?? 'uz',
        regionCode: over.regionCode,
        ageGroup: over.ageGroup,
        isTelegramVerified: true,
        lastActiveAt: new Date(),
        telegramIdentity: {
          create: {
            telegramId: BigInt(9_000_000 + counter),
            botStartedAt: new Date(),
            botBlockedAt: over.blocked ? new Date() : null,
          },
        },
      },
    });
    return user;
  };

  const content = {
    uz: { text: 'Chegirma bor!', buttonText: 'Ochish', buttonUrl: 'https://sellzen.uz/x' },
  };
  const make = (over: Record<string, unknown> = {}) =>
    prisma.broadcast.create({
      data: {
        name: 'B',
        content,
        segment: {},
        status: 'scheduled',
        scheduledAt: new Date(),
        ...over,
      },
    });
  /** Ticks until nothing is left; returns messages per tick. */
  const drain = async (max = 20) => {
    const perTick: number[] = [];
    for (let i = 0; i < max; i += 1) {
      const { sent } = await engine.pump();
      perTick.push(sent);
      const b = await prisma.broadcast.findFirst();
      if (b && b.status !== 'sending' && b.status !== 'scheduled') break;
    }
    return perTick;
  };

  it('builds the audience from the segment and leaves out blocked and opted-out users', async () => {
    const a = await person({ lang: 'uz', regionCode: 'TAS' });
    await person({ lang: 'ru', regionCode: 'TAS' });
    await person({ lang: 'uz', regionCode: 'SAM' });
    const out = await person({ lang: 'uz', regionCode: 'TAS' });
    await prisma.userSettings.create({ data: { userId: out.id, adsOptOut: true } });
    await person({ lang: 'uz', regionCode: 'TAS', blocked: true });
    expect(await engine.audienceCount({})).toBe(3);
    expect(await engine.audienceCount({ langs: ['uz'], regionCodes: ['TAS'] })).toBe(1);
    expect(a.id).toBeTruthy();
  });

  it('sends at most 25 messages a second and finishes with a report', async () => {
    for (let i = 0; i < 60; i += 1) await person();
    const b = await make();
    const perTick = await drain();
    expect(Math.max(...perTick)).toBeLessThanOrEqual(25);
    expect(perTick.reduce((x, y) => x + y, 0)).toBe(60);
    const report = await engine.report(b.id);
    expect(report).toMatchObject({ queued: 60, delivered: 60, blocked: 0, failed: 0, pending: 0 });
    expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      'finished',
    );
    // Ad label, localized text and the opt-out button are in every message.
    const [, text, extra] = sendMessage.mock.calls[0]!;
    expect(text).toContain('Reklama');
    expect(text).toContain('Chegirma bor!');
    expect(JSON.stringify(extra.reply_markup)).toContain('ads:off:');
  });

  it('never sends a user a second ad within a week (13.3.3)', async () => {
    for (let i = 0; i < 5; i += 1) await person();
    const first = await make();
    await drain();
    expect(await engine.report(first.id)).toMatchObject({ delivered: 5 });
    await make({ name: 'B2' });
    // Audience is empty for the second broadcast because everyone got an ad today.
    await engine.pump();
    const second = await prisma.broadcast.findFirstOrThrow({ where: { name: 'B2' } });
    expect(await engine.report(second.id)).toMatchObject({ queued: 0, delivered: 0 });

    // A user queued earlier but sent an ad by another broadcast meanwhile is skipped at send time.
    const late = await person();
    const third = await make({ name: 'B3', status: 'paused' });
    await prisma.broadcastDelivery.create({ data: { broadcastId: third.id, userId: late.id } });
    await prisma.broadcastDelivery.create({
      data: { broadcastId: first.id, userId: late.id, status: 'sent', sentAt: new Date() },
    });
    await prisma.broadcast.update({
      where: { id: third.id },
      data: { status: 'sending', startedAt: new Date() },
    });
    sendMessage.mockClear();
    await engine.pump();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(await engine.report(third.id)).toMatchObject({ skipped: 1, delivered: 0 });
  });

  it('marks a 403 as blocked and stops writing to that user', async () => {
    const u = await person();
    const b = await make();
    sendMessage.mockRejectedValueOnce(
      new GrammyError(
        'x',
        { ok: false, error_code: 403, description: 'blocked' } as never,
        'sendMessage',
        {},
      ),
    );
    await drain();
    expect(await engine.report(b.id)).toMatchObject({ blocked: 1, delivered: 0 });
    const identity = await prisma.telegramIdentity.findUniqueOrThrow({ where: { userId: u.id } });
    expect(identity.botBlockedAt).not.toBeNull();
  });

  it('honours retry_after: nothing is sent while Telegram asks us to wait, then it resumes', async () => {
    for (let i = 0; i < 3; i += 1) await person();
    const b = await make();
    sendMessage.mockRejectedValueOnce(
      new GrammyError(
        'x',
        {
          ok: false,
          error_code: 429,
          description: 'flood',
          parameters: { retry_after: 2 },
        } as never,
        'sendMessage',
        {},
      ),
    );
    await engine.pump();
    expect(await redis.get('bc:flood')).toBe('1');
    const calls = sendMessage.mock.calls.length;
    await engine.pump();
    expect(sendMessage.mock.calls.length).toBe(calls); // paused
    await redis.del('bc:flood');
    await drain();
    expect(await engine.report(b.id)).toMatchObject({ delivered: 3, failed: 0 });
  });

  it('the opt-out button turns ads off for that user only', async () => {
    const u = await person();
    const other = await person();
    const b = await make();
    await drain();
    const delivery = await prisma.broadcastDelivery.findFirstOrThrow({
      where: { broadcastId: b.id, userId: u.id },
    });
    const identity = await prisma.telegramIdentity.findUniqueOrThrow({
      where: { userId: other.id },
    });
    // Someone else's chat cannot use this button.
    expect(await engine.optOut(delivery.id, Number(identity.telegramId))).toBeNull();
    const own = await prisma.telegramIdentity.findUniqueOrThrow({ where: { userId: u.id } });
    expect(await engine.optOut(delivery.id, Number(own.telegramId))).toBe('uz');
    expect(
      (await prisma.userSettings.findUniqueOrThrow({ where: { userId: u.id } })).adsOptOut,
    ).toBe(true);
    expect(await prisma.userSettings.findUnique({ where: { userId: other.id } })).toBeNull();
    expect(await engine.report(b.id)).toMatchObject({ optedOut: 1 });
    expect(await engine.audienceCount({})).toBe(0); // both got an ad today / one opted out
  });

  it('counts a click and redirects to the sponsor link', async () => {
    await person();
    const b = await make();
    await drain();
    const d = await prisma.broadcastDelivery.findFirstOrThrow({ where: { broadcastId: b.id } });
    const res = await http().get(`/api/v1/r/${d.id}`).expect(302);
    expect(res.headers.location).toBe('https://sellzen.uz/x');
    expect(await engine.report(b.id)).toMatchObject({ clicked: 1 });
    await http().get('/api/v1/r/00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('paid mode is used only when the setting allows it, and overflow is counted', async () => {
    for (let i = 0; i < 40; i += 1) await person();
    await make({ paid: true });
    const first = await engine.pump();
    expect(first.sent).toBeLessThanOrEqual(25); // setting is off: free rate
    await app.get(PrismaService).systemSetting.upsert({
      where: { key: 'broadcast.paid_mode' },
      create: { key: 'broadcast.paid_mode', value: 1 },
      update: { value: 1 },
    });
    app.get(SettingsService).invalidate();
    const second = await engine.pump();
    expect(second.sent).toBe(15 + 0); // the rest of the audience in one second
    const b = await prisma.broadcast.findFirstOrThrow();
    expect(b.paidOverflow).toBe(0); // 15 < 30 free messages: no Star cost
  });

  it('simulates a large queue: claims never exceed the rate and rows are not duplicated', async () => {
    const total = 5000;
    await prisma.$executeRaw`
      INSERT INTO users (id, public_id, display_name, lang, status, is_telegram_verified, created_at, updated_at)
      SELECT gen_random_uuid(), 'sim' || lpad(g::text, 5, '0'), 'S' || g, 'uz', 'active', true, now(), now()
      FROM generate_series(1, ${total}) g`;
    await prisma.$executeRaw`
      INSERT INTO telegram_identities (id, user_id, telegram_id, bot_started_at, created_at, updated_at)
      SELECT gen_random_uuid(), u.id, 7000000 + row_number() OVER (), now(), now(), now() FROM users u WHERE u.public_id LIKE 'sim%'`;
    const b = await make();
    let ticks = 0;
    let sentTotal = 0;
    while (ticks < 400) {
      const { sent } = await engine.pump();
      expect(sent).toBeLessThanOrEqual(25);
      sentTotal += sent;
      ticks += 1;
      if ((await prisma.broadcast.findUniqueOrThrow({ where: { id: b.id } })).status === 'finished')
        break;
    }
    expect(sentTotal).toBe(total);
    expect(sendMessage).toHaveBeenCalledTimes(total);
    expect(await engine.report(b.id)).toMatchObject({
      queued: total,
      delivered: total,
      pending: 0,
    });
    // 5 000 messages at 25/s is 200 seconds; the same pace gives about 22 hours for 2 million.
    expect(ticks).toBe(total / 25 + 1);
  }, 120_000);

  describe('admin API', () => {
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
    const post = (s: { cookie: string }, path: string, body?: object, totp?: string) => {
      let r = http()
        .post(`/api/v1/admin/broadcasts${path}`)
        .set('Cookie', s.cookie)
        .set('X-Davra-Admin', '1');
      if (totp) r = r.set('X-Admin-Totp', totp);
      return body ? r.send(body) : r;
    };
    const body = { name: 'Spring', content, segment: { langs: ['uz'] } };

    it('creates a draft, previews the audience and needs a second confirmation to start', async () => {
      await person();
      await person({ lang: 'ru' });
      const boss = await signIn('super_admin');
      const created = await post(boss, '', body).expect(201);
      const id = created.body.id as string;
      const size = await post(boss, '/audience', { langs: ['uz'] }).expect(200);
      expect(size.body.count).toBe(1);

      await post(boss, `/${id}/start`, {}).expect(403); // no 2FA code
      const keys = await redis.keys('admin:totp:*');
      if (keys.length > 0) await redis.del(...keys);
      await post(boss, `/${id}/start`, {}, generateSync({ secret: boss.secret })).expect(200);
      await engine.pump();
      await drain();
      const detail = await http()
        .get(`/api/v1/admin/broadcasts/${id}`)
        .set('Cookie', boss.cookie)
        .expect(200);
      expect(detail.body.status).toBe('finished');
      expect(detail.body.report).toMatchObject({ delivered: 1 });
      const log = await prisma.auditLog.findMany({
        where: { action: { startsWith: 'broadcast.' } },
      });
      expect(log.map((l) => l.action).sort()).toEqual(['broadcast.create', 'broadcast.start']);
    });

    it('rejects bad content and paid mode while it is switched off; moderators cannot write', async () => {
      const boss = await signIn('super_admin');
      await post(boss, '', {
        ...body,
        content: { uz: { text: 'Bosing', buttonText: 'x' } },
      }).expect(400);
      await post(boss, '', {
        ...body,
        content: { uz: { text: 'Hi', buttonText: 'x', buttonUrl: 'http://a.b' } },
      }).expect(400);
      const paid = await post(boss, '', { ...body, paid: true }).expect(201);
      const keys = await redis.keys('admin:totp:*');
      if (keys.length > 0) await redis.del(...keys);
      const res = await post(
        boss,
        `/${paid.body.id}/start`,
        {},
        generateSync({ secret: boss.secret }),
      ).expect(400);
      expect(res.body.error.code).toBe('PAID_MODE_DISABLED');
      const mod = await signIn('moderator');
      await post(mod, '', body).expect(403);
    });

    it('cancel drops the queue but keeps what was already sent', async () => {
      for (let i = 0; i < 40; i += 1) await person();
      const boss = await signIn('super_admin');
      const b = await make();
      await engine.pump(); // 25 sent
      await post(boss, `/${b.id}/cancel`).expect(200);
      const report = await engine.report(b.id);
      expect(report).toMatchObject({ delivered: 25, skipped: 15 });
      expect((await prisma.broadcast.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
        'cancelled',
      );
      await engine.pump();
      expect(sendMessage).toHaveBeenCalledTimes(25);
    });
  });
});
