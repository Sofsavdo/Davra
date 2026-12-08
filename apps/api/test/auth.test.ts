import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../src/modules/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

describe('auth (TZ 3, 7.3)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  interface GuestResult {
    user: { id: string; displayName: string };
    accessToken: string;
    refreshToken: string;
    guestToken: string;
    recoveryCode: string;
    deviceId: string;
    cookies: string[];
  }

  const newGuest = async (name = 'Ali', deviceId = randomUUID()): Promise<GuestResult> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId, src: 'instagram' })
      .expect(200);
    return { ...res.body, deviceId, cookies: res.headers['set-cookie'] as unknown as string[] };
  };

  const initData = (id: number, extra: Record<string, unknown> = {}) =>
    signInitData(TEST_BOT_TOKEN, {
      user: { id, first_name: 'Telegram', username: `tg${id}` },
      ...extra,
    });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(() => resetState(app));
  afterAll(() => app.close());

  describe('guest profile (TZ 3.1)', () => {
    it('is created with only a name and returns tokens, a guest token and a recovery code', async () => {
      const guest = await newGuest();
      expect(guest.user).toMatchObject({
        displayName: 'Ali',
        isTelegramVerified: false,
        status: 'active',
      });
      expect(guest.accessToken).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
      expect(guest.recoveryCode).toMatch(/^[A-Z2-9]{6}$/);
      expect(guest.cookies.join(';')).toMatch(/davra_gt=.*HttpOnly/);
      const consents = await prisma.userConsent.findMany({ where: { userId: guest.user.id } });
      expect(consents.map((c) => c.kind).sort()).toEqual(['privacy', 'terms']);

      const me = await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .expect(200);
      expect(me.body.id).toBe(guest.user.id);
    });

    it('requires a name and accepted terms for a new profile', async () => {
      const deviceId = randomUUID();
      const noName = await http()
        .post('/api/v1/auth/guest')
        .send({ deviceId, acceptTerms: true })
        .expect(400);
      expect(noName.body.error.code).toBe('NAME_REQUIRED');
      const noTerms = await http()
        .post('/api/v1/auth/guest')
        .send({ deviceId, name: 'Ali' })
        .expect(400);
      expect(noTerms.body.error.code).toBe('TERMS_REQUIRED');
    });

    it('rejects an abusive name through the moderation filter', async () => {
      const res = await http()
        .post('/api/v1/auth/guest')
        .send({ name: 'сука', acceptTerms: true, deviceId: randomUUID() })
        .expect(400);
      expect(res.body.error).toMatchObject({
        code: 'NAME_REJECTED',
        details: { reasons: ['profanity'] },
      });
    });

    it('resumes the same profile from the guest token without a new code', async () => {
      const guest = await newGuest();
      const res = await http()
        .post('/api/v1/auth/guest')
        .send({ guestToken: guest.guestToken, deviceId: guest.deviceId })
        .expect(200);
      expect(res.body.user.id).toBe(guest.user.id);
      expect(res.body.recoveryCode).toBeUndefined();
    });

    it('resumes from the httpOnly cookie when storage was wiped', async () => {
      const guest = await newGuest();
      const cookie = guest.cookies.find((c) => c.startsWith('davra_gt='))!.split(';')[0]!;
      const res = await http()
        .post('/api/v1/auth/guest')
        .set('Cookie', cookie)
        .send({ deviceId: guest.deviceId })
        .expect(200);
      expect(res.body.user.id).toBe(guest.user.id);
    });
    it('limits sign-ups per device, not per shared carrier IP (Q35)', async () => {
      const deviceId = randomUUID();
      for (let i = 0; i < 60; i++) await newGuest('Ali', deviceId);
      const limited = await http()
        .post('/api/v1/auth/guest')
        .send({ name: 'Ali', acceptTerms: true, deviceId });
      expect(limited.status).toBe(429);
      // Someone else behind the same IP is not affected.
      await newGuest('Vali');
    });
  });

  describe('recovery code (TZ 3.1)', () => {
    it('restores the profile on a new device and rotates the code', async () => {
      const guest = await newGuest();
      const res = await http()
        .post('/api/v1/auth/recover')
        .send({ code: guest.recoveryCode.toLowerCase(), deviceId: randomUUID() })
        .expect(200);
      expect(res.body.user.id).toBe(guest.user.id);
      expect(res.body.recoveryCode).not.toBe(guest.recoveryCode);

      const reuse = await http()
        .post('/api/v1/auth/recover')
        .send({ code: guest.recoveryCode, deviceId: randomUUID() });
      expect(reuse.status).toBe(401);
    });

    it('is rate limited per IP', async () => {
      for (let i = 0; i < 5; i++) {
        await http()
          .post('/api/v1/auth/recover')
          .send({ code: 'AAAAAA', deviceId: randomUUID() })
          .expect(401);
      }
      const limited = await http()
        .post('/api/v1/auth/recover')
        .send({ code: 'AAAAAA', deviceId: randomUUID() });
      expect(limited.status).toBe(429);
      expect(limited.headers['retry-after']).toBeDefined();
      expect(limited.body.error.code).toBe('RATE_LIMITED');
    });

    it('never opens a Telegram-verified profile', async () => {
      const guest = await newGuest();
      await http()
        .post('/api/v1/auth/telegram-link')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .send({ initData: initData(500), deviceId: guest.deviceId })
        .expect(200);
      const res = await http()
        .post('/api/v1/auth/recover')
        .send({ code: guest.recoveryCode, deviceId: randomUUID() });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('USE_TELEGRAM');
    });
  });

  describe('refresh tokens (TZ 7.3)', () => {
    it('rotate on every refresh', async () => {
      const guest = await newGuest();
      const res = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: guest.refreshToken, deviceId: guest.deviceId })
        .expect(200);
      expect(res.body.refreshToken).not.toBe(guest.refreshToken);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${res.body.accessToken}`)
        .expect(200);
    });

    it('detect reuse of a rotated token and revoke the whole family', async () => {
      const guest = await newGuest();
      const first = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: guest.refreshToken, deviceId: guest.deviceId })
        .expect(200);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: guest.refreshToken, deviceId: guest.deviceId })
        .expect(401);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: first.body.refreshToken, deviceId: guest.deviceId })
        .expect(401);
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${first.body.accessToken}`)
        .expect(401);
    });

    it('are bound to the device', async () => {
      const guest = await newGuest();
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: guest.refreshToken, deviceId: randomUUID() })
        .expect(401);
    });

    it('logout revokes the current session', async () => {
      const guest = await newGuest();
      await http()
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .expect(204);
      const res = await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .expect(401);
      expect(res.body.error.code).toBe('SESSION_REVOKED');
    });
  });

  describe('Telegram Mini App sign-in (TZ 3.2, 13.1.4)', () => {
    it('creates a verified profile from valid initData', async () => {
      const res = await http()
        .post('/api/v1/auth/telegram')
        .send({ initData: initData(1001), deviceId: randomUUID() })
        .expect(200);
      expect(res.body.user).toMatchObject({
        isTelegramVerified: true,
        displayName: 'Telegram',
        telegram: { username: 'tg1001' },
      });
    });

    it('returns the same profile on every sign-in (one user, one profile)', async () => {
      const a = await http()
        .post('/api/v1/auth/telegram')
        .send({ initData: initData(1002), deviceId: randomUUID() });
      const b = await http()
        .post('/api/v1/auth/telegram')
        .send({ initData: initData(1002), deviceId: randomUUID() });
      expect(a.body.user.id).toBe(b.body.user.id);
    });

    it('rejects forged, foreign and expired initData', async () => {
      const forged = initData(1003).replace('tg1003', 'tg9999');
      const foreign = signInitData('999:other-bot', { user: { id: 1003 } });
      const expired = initData(1003, { auth_date: Math.floor(Date.now() / 1000) - 86_401 });
      for (const [data, code] of [
        [forged, 'TELEGRAM_INVALID'],
        [foreign, 'TELEGRAM_INVALID'],
        [expired, 'TELEGRAM_EXPIRED'],
      ] as const) {
        const res = await http()
          .post('/api/v1/auth/telegram')
          .send({ initData: data, deviceId: randomUUID() });
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe(code);
      }
      expect(await prisma.telegramIdentity.count()).toBe(0);
    });

    it('turns this device’s guest into the Telegram profile when Telegram is new', async () => {
      const guest = await newGuest();
      const res = await http()
        .post('/api/v1/auth/telegram')
        .send({ initData: initData(1004), deviceId: guest.deviceId, guestToken: guest.guestToken })
        .expect(200);
      expect(res.body.user).toMatchObject({
        id: guest.user.id,
        isTelegramVerified: true,
        displayName: 'Ali',
      });
    });
  });

  describe('guest → Telegram link and merge (TZ 3.1, 13.1.3)', () => {
    it('merges the guest into an existing Telegram profile without losing data', async () => {
      const tg = await http()
        .post('/api/v1/auth/telegram')
        .send({ initData: initData(2001), deviceId: randomUUID() });
      const guest = await newGuest('Vali');
      await prisma.user.update({ where: { id: guest.user.id }, data: { regionCode: 'SA' } });

      const res = await http()
        .post('/api/v1/auth/telegram-link')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .send({ initData: initData(2001), deviceId: guest.deviceId })
        .expect(200);

      expect(res.body.user.id).toBe(tg.body.user.id);
      expect(res.body.user.regionCode).toBe('SA'); // gap filled from the guest
      const oldGuest = await prisma.user.findUniqueOrThrow({ where: { id: guest.user.id } });
      expect(oldGuest).toMatchObject({ status: 'merged', mergedIntoId: tg.body.user.id });
      expect(await prisma.userMerge.count({ where: { fromUserId: guest.user.id } })).toBe(1);

      const stale = await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .expect(401);
      expect(stale.body.error.code).toMatch(/SESSION_REVOKED|PROFILE_MERGED/);

      // The old guest token now leads to the surviving profile.
      const resumed = await http()
        .post('/api/v1/auth/guest')
        .send({ guestToken: guest.guestToken, deviceId: guest.deviceId })
        .expect(200);
      expect(resumed.body.user.id).toBe(tg.body.user.id);
    });

    it('refuses to link a second, different Telegram account', async () => {
      const guest = await newGuest();
      const linked = await http()
        .post('/api/v1/auth/telegram-link')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .send({ initData: initData(3001), deviceId: guest.deviceId })
        .expect(200);
      const res = await http()
        .post('/api/v1/auth/telegram-link')
        .set('Authorization', `Bearer ${linked.body.accessToken}`)
        .send({ initData: initData(3002), deviceId: guest.deviceId })
        .expect(409);
      expect(res.body.error.code).toBe('ALREADY_LINKED');
    });

    it('links through the bot deep link once the bot confirms it', async () => {
      const guest = await newGuest();
      const auth = { Authorization: `Bearer ${guest.accessToken}` };
      const start = await http().post('/api/v1/auth/telegram-link/start').set(auth).expect(201);
      expect(start.body.url).toMatch(/^https:\/\/t\.me\/davra_test_bot\?start=link_[\w-]{43}$/);

      const pending = await http()
        .post('/api/v1/auth/telegram-link')
        .set(auth)
        .send({ linkToken: start.body.linkToken, deviceId: guest.deviceId })
        .expect(409);
      expect(pending.body.error.code).toBe('LINK_PENDING');

      expect(
        await app
          .get(AuthService)
          .confirmLink(start.body.linkToken, { id: 4001, firstName: 'Bot' }),
      ).toBe(true);
      const done = await http()
        .post('/api/v1/auth/telegram-link')
        .set(auth)
        .send({ linkToken: start.body.linkToken, deviceId: guest.deviceId })
        .expect(200);
      expect(done.body.user).toMatchObject({ id: guest.user.id, isTelegramVerified: true });

      // One-time token.
      await http()
        .post('/api/v1/auth/telegram-link')
        .set({ Authorization: `Bearer ${done.body.accessToken}` })
        .send({ linkToken: start.body.linkToken, deviceId: guest.deviceId })
        .expect(401);
    });
  });

  describe('profile (TZ 3.4)', () => {
    it('updates allowed fields and moderates the name', async () => {
      const guest = await newGuest();
      const auth = { Authorization: `Bearer ${guest.accessToken}` };
      const res = await http()
        .patch('/api/v1/me')
        .set(auth)
        .send({ displayName: '  Ali  Valiyev ', regionCode: 'TK', lang: 'ru', ageGroup: '16_17' })
        .expect(200);
      expect(res.body).toMatchObject({
        displayName: 'Ali Valiyev',
        regionCode: 'TK',
        lang: 'ru',
        ageGroup: '16_17',
      });
      await http()
        .patch('/api/v1/me')
        .set(auth)
        .send({ displayName: 'visit t.me/spam' })
        .expect(400);
      await http().patch('/api/v1/me').set(auth).send({ regionCode: 'XX' }).expect(400);
      await http().patch('/api/v1/me').set(auth).send({ isTelegramVerified: true }).expect(400);
    });

    it('records a deletion request with status history', async () => {
      const guest = await newGuest();
      await http()
        .post('/api/v1/me/delete-request')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .expect(204);
      const history = await prisma.userStatusHistory.findMany({ where: { userId: guest.user.id } });
      expect(history.map((h) => h.toStatus)).toEqual(['active', 'deletion_requested']);
    });

    it('blocks a blocked user from signing in', async () => {
      const guest = await newGuest();
      await prisma.user.update({ where: { id: guest.user.id }, data: { status: 'blocked' } });
      await http()
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${guest.accessToken}`)
        .expect(403);
      await http()
        .post('/api/v1/auth/guest')
        .send({ guestToken: guest.guestToken, deviceId: guest.deviceId })
        .expect(403);
    });
  });

  it('append-only journals refuse UPDATE and DELETE (DB trigger)', async () => {
    const guest = await newGuest();
    await expect(
      prisma.userStatusHistory.deleteMany({ where: { userId: guest.user.id } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.userConsent.updateMany({ data: { granted: false } })).rejects.toThrow(
      /append-only/,
    );
  });
});
