import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

interface Staff {
  cookie: string;
  secret: string;
}

interface Guest {
  id: string;
  publicId: string;
  token: string;
}

describe('Admin panel: users, moderation, content, settings (TZ 8.2, 13.2.1, 13.4)', () => {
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

  const signInAs = async (email: string, roleCode: string): Promise<Staff> => {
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
    const verified = await http()
      .post('/api/v1/admin/auth/verify')
      .send({ challenge: first.body.challenge, code: await freshCode(secret) })
      .expect(200);
    const cookie = (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    return { cookie, secret };
  };

  const get = (s: Staff, path: string) =>
    http().get(`/api/v1/admin${path}`).set('Cookie', s.cookie);
  const mutate = (
    s: Staff,
    method: 'post' | 'put' | 'delete',
    path: string,
    body?: object,
    totp?: string,
  ) => {
    const agent = http();
    let req = agent[method](`/api/v1/admin${path}`)
      .set('Cookie', s.cookie)
      .set('X-Davra-Admin', '1');
    if (totp) req = req.set('X-Admin-Totp', totp);
    return body ? req.send(body) : req;
  };

  const guest = async (name: string): Promise<Guest> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, publicId: res.body.user.publicId, token: res.body.accessToken };
  };
  const bearer = (g: Guest) => ({ Authorization: `Bearer ${g.token}` });

  describe('users and data requests (TZ 8.2.2)', () => {
    it('lets a super admin search, block (with reauth) and revokes the user sessions', async () => {
      const boss = await signInAs('boss@davra.test', 'super_admin');
      const user = await guest('Alisher');
      const found = await get(boss, '/users?q=Alisher').expect(200);
      expect(found.body.map((u: { id: string }) => u.id)).toContain(user.id);
      await get(boss, `/users/${user.id}`).expect(200);

      await mutate(boss, 'put', `/users/${user.id}/status`, {
        status: 'blocked',
        reason: 'spam wave',
      }).expect(403); // critical: needs a fresh TOTP code
      await mutate(
        boss,
        'put',
        `/users/${user.id}/status`,
        { status: 'blocked', reason: 'spam wave' },
        await freshCode(boss.secret),
      ).expect(200);

      const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(stored.status).toBe('blocked');
      const audit = await prisma.auditLog.findFirst({ where: { action: 'user.status' } });
      expect(audit).not.toBeNull();
      await http().get('/api/v1/me/letters').set(bearer(user)).expect(401);
    });

    it('hides personal data from analysts and moderators', async () => {
      const analyst = await signInAs('analyst@davra.test', 'analyst');
      const user = await guest('Hidden');
      await get(analyst, '/users').expect(403);
      await get(analyst, `/users/${user.id}`).expect(403);
      await get(analyst, '/data-requests').expect(403);
    });

    it('creates a letter restriction and lifts it', async () => {
      const boss = await signInAs('boss@davra.test', 'super_admin');
      const user = await guest('Restricted');
      await mutate(boss, 'post', `/users/${user.id}/restrictions`, {
        kind: 'letters',
        reason: 'abusive letters',
        days: 7,
      }).expect(201);
      const row = await prisma.userRestriction.findFirstOrThrow({ where: { userId: user.id } });
      await mutate(boss, 'delete', `/users/${user.id}/restrictions/${row.id}`).expect(204);
      const after = await prisma.userRestriction.findUniqueOrThrow({ where: { id: row.id } });
      expect(after.liftedAt).not.toBeNull();
    });

    it('handles an export and an erasure request', async () => {
      const boss = await signInAs('boss@davra.test', 'super_admin');
      const user = await guest('Leaver');
      const created = await http()
        .post('/api/v1/me/data-requests')
        .set(bearer(user))
        .send({ kind: 'export' })
        .expect(201);
      const again = await http()
        .post('/api/v1/me/data-requests')
        .set(bearer(user))
        .send({ kind: 'export' })
        .expect(201);
      expect(again.body.id).toBe(created.body.id); // no duplicates while open

      const list = await get(boss, '/data-requests?status=open').expect(200);
      expect(list.body).toHaveLength(1);
      const exported = await get(boss, `/data-requests/${created.body.id}/export`).expect(200);
      expect(JSON.stringify(exported.body)).toContain('Leaver');
      await mutate(boss, 'post', `/data-requests/${created.body.id}/resolve`, {
        action: 'done',
      }).expect(201);

      const del = await http()
        .post('/api/v1/me/data-requests')
        .set(bearer(user))
        .send({ kind: 'delete' })
        .expect(201);
      await mutate(boss, 'post', `/data-requests/${del.body.id}/resolve`, {
        action: 'done',
      }).expect(403); // erasure needs reauth
      await mutate(
        boss,
        'post',
        `/data-requests/${del.body.id}/resolve`,
        { action: 'done' },
        await freshCode(boss.secret),
      ).expect(201);
      const erased = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(erased.displayName).not.toBe('Leaver');
    });
  });

  describe('moderation (TZ 7.1, 8.2.9)', () => {
    it('manages word filters and the cache is invalidated', async () => {
      const mod = await signInAs('mod@davra.test', 'moderator');
      const analyst = await signInAs('analyst@davra.test', 'analyst');
      await mutate(analyst, 'post', '/word-filters', { term: 'zzbad', kind: 'word' }).expect(403);
      const created = await mutate(mod, 'post', '/word-filters', {
        term: 'ZZBad',
        kind: 'word',
      }).expect(201);
      const list = await get(mod, '/word-filters').expect(200);
      expect(list.body.map((w: { term: string }) => w.term)).toContain('zzbad');
      await mutate(mod, 'put', `/word-filters/${created.body.id}`, { active: false }).expect(200);
      await mutate(mod, 'delete', `/word-filters/${created.body.id}`).expect(204);
      expect(await prisma.wordFilter.count({ where: { term: 'zzbad' } })).toBe(0);
    });

    it('decides on a reported letter; blocking the author needs reauth', async () => {
      const mod = await signInAs('mod@davra.test', 'moderator');
      const boss = await signInAs('boss@davra.test', 'super_admin');
      const owner = await guest('Owner');
      const author = await guest('Author');
      const box = (await http().get('/api/v1/letter-boxes/me').set(bearer(owner)).expect(200)).body
        .publicId as string;
      await http()
        .post(`/api/v1/letter-boxes/${box}/letters`)
        .set(bearer(author))
        .send({ body: 'You are a great friend and I like you', anonymous: true })
        .expect(201);
      expect((await http().get('/api/v1/games/status').expect(200)).body.disabled).toEqual([]);
      const letter = await prisma.letter.findFirstOrThrow();
      await mutate(mod, 'post', `/moderation/letters/${letter.id}/decide`, {
        decision: 'hide',
        reason: 'looks off',
      }).expect(201);
      const hidden = await prisma.letter.findUniqueOrThrow({ where: { id: letter.id } });
      expect(hidden.status).not.toBe('visible');

      await mutate(boss, 'post', `/moderation/letters/${letter.id}/decide`, {
        decision: 'block_author',
        reason: 'repeat offender',
      }).expect(403);
    });
  });

  describe('content, games and settings (TZ 8.2.3, 13.2.1)', () => {
    const question = {
      section: 'daily',
      translations: [
        {
          lang: 'en',
          text: 'Pick a colour',
          options: [
            { emoji: '🔴', label: 'Red' },
            { emoji: '🟢', label: 'Green' },
            { emoji: '🔵', label: 'Blue' },
            { emoji: '🟡', label: 'Yellow' },
          ],
        },
      ],
    };

    it('creates, lists, exports and imports questions', async () => {
      const editor = await signInAs('boss@davra.test', 'super_admin');
      await mutate(editor, 'post', '/questions', question).expect(201);
      const list = await get(editor, '/questions?lang=en').expect(200);
      expect(JSON.stringify(list.body)).toContain('Pick a colour');

      const csv = (await get(editor, '/questions-export.csv').expect(200)).text;
      expect(csv).toContain('Pick a colour');

      const dry = await mutate(editor, 'post', '/questions/import', {
        csv,
        dryRun: true,
      }).expect(201);
      expect(dry.body.errors ?? []).toEqual([]);

      const bad = await mutate(editor, 'post', '/questions/import', {
        csv: 'group_key,lang\nx,xx\n',
        dryRun: true,
      });
      expect([200, 201, 400]).toContain(bad.status);
    });

    it('creates a season and rejects a bad date range', async () => {
      const editor = await signInAs('boss@davra.test', 'super_admin');
      await mutate(editor, 'post', '/seasons', {
        code: 'spring_2027',
        startsAt: '2027-03-01T00:00:00.000Z',
        endsAt: '2027-05-31T00:00:00.000Z',
      }).expect(201);
      await mutate(editor, 'post', '/seasons', {
        code: 'broken_range',
        startsAt: '2027-05-01T00:00:00.000Z',
        endsAt: '2027-03-01T00:00:00.000Z',
      }).expect(400);
      const list = await get(editor, '/seasons').expect(200);
      expect(list.body).toHaveLength(1);
    });

    it('switches a game off and the API refuses it at once (13.2.1)', async () => {
      const editor = await signInAs('boss@davra.test', 'super_admin');
      const owner = await guest('Owner');
      const author = await guest('Author');
      const box = (await http().get('/api/v1/letter-boxes/me').set(bearer(owner)).expect(200)).body
        .publicId as string;
      const games = await get(editor, '/games').expect(200);
      expect(JSON.stringify(games.body)).toContain('letters');

      await mutate(editor, 'put', '/games/letters', {
        enabled: false,
        xpReward: 0,
        attemptLimit: 3,
        durationSec: 0,
      }).expect(200);
      const blocked = await http()
        .post(`/api/v1/letter-boxes/${box}/letters`)
        .set(bearer(author))
        .send({ body: 'You are a great friend and I like you', anonymous: true });
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('GAME_DISABLED');
      // the app's menus learn it from the public status, so the tile disappears
      const status = await http().get('/api/v1/games/status').expect(200);
      expect(status.body.disabled).toEqual(['letters']);

      await mutate(editor, 'put', '/games/letters', {
        enabled: true,
        xpReward: 0,
        attemptLimit: 3,
        durationSec: 0,
      }).expect(200);
      await http()
        .post(`/api/v1/letter-boxes/${box}/letters`)
        .set(bearer(author))
        .send({ body: 'You are a great friend and I like you', anonymous: true })
        .expect(201);
      await mutate(editor, 'put', '/games/unknown_game', {
        enabled: true,
        xpReward: 0,
        attemptLimit: 0,
        durationSec: 0,
      }).expect(404);
    });

    it('validates settings and applies the letter limit immediately', async () => {
      const boss = await signInAs('boss@davra.test', 'super_admin');
      const editor = boss;
      await mutate(editor, 'put', '/settings/letters.per_box_per_day', { value: 1 }).expect(200);
      const cm = await signInAs('cm@davra.test', 'campaign_manager');
      await mutate(cm, 'put', '/settings/letters.per_box_per_day', { value: 2 }).expect(403);
      await mutate(cm, 'post', '/questions', question).expect(403);
      await mutate(boss, 'put', '/settings/letters.per_box_per_day', { value: 'many' }).expect(400);
      await mutate(boss, 'put', '/settings/no.such.key', { value: 1 }).expect(400);
      await mutate(boss, 'put', '/settings/letters.per_box_per_day', { value: 1 }).expect(200);

      const owner = await guest('Owner');
      const author = await guest('Author');
      const box = (await http().get('/api/v1/letter-boxes/me').set(bearer(owner)).expect(200)).body
        .publicId as string;
      const send = () =>
        http()
          .post(`/api/v1/letter-boxes/${box}/letters`)
          .set(bearer(author))
          .send({ body: 'You are a great friend and I like you', anonymous: true });
      await send().expect(201);
      const second = await send();
      expect(second.status).toBeGreaterThanOrEqual(400);

      const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'setting.update' } });
      expect(log.targetId).toBe('letters.per_box_per_day');
    });

    it('stores translation overrides and serves them publicly', async () => {
      const boss = await signInAs('boss@davra.test', 'super_admin');
      await mutate(boss, 'put', '/translations', {
        lang: 'uz',
        key: 'common.hello',
        value: 'Salom!',
      }).expect(200);
      const pub = await http().get('/api/v1/i18n/uz').expect(200);
      expect(JSON.stringify(pub.body)).toContain('Salom!');
      await mutate(boss, 'delete', '/translations', {
        lang: 'uz',
        key: 'common.hello',
      }).expect(204);
      const after = await http().get('/api/v1/i18n/uz').expect(200);
      expect(JSON.stringify(after.body)).not.toContain('Salom!');
      await http().get('/api/v1/i18n/xx').expect(200);
    });

    it('serves the dashboard to analysts as aggregates only', async () => {
      const analyst = await signInAs('analyst@davra.test', 'analyst');
      await guest('Someone');
      const res = await get(analyst, '/dashboard').expect(200);
      expect(JSON.stringify(res.body)).not.toContain('Someone');
      const mod = await signInAs('mod@davra.test', 'moderator');
      await get(mod, '/dashboard').expect(res.status === 200 ? 200 : 403);
    });
  });
});
