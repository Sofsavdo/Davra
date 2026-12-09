import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { decryptSecret } from '../src/modules/admin/totp';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';

interface Staff {
  email: string;
  cookie: string;
  secret: string;
}

describe('Admin panel: auth, RBAC, audit (TZ 8, 7.3, 13.4.1, 13.4.2)', () => {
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

  /** A TOTP code that was not used yet (each time step is single-use). */
  const freshCode = async (secret: string): Promise<string> => {
    const keys = await redis.keys('admin:totp:*');
    if (keys.length > 0) await redis.del(...keys);
    return generateSync({ secret });
  };

  const createAdmin = async (email: string, roleCode: string, mustChange = false) => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    return prisma.adminUser.create({
      data: {
        email,
        displayName: email.split('@')[0]!,
        passwordHash: await hashPassword(PASSWORD),
        mustChangePassword: mustChange,
        roles: { create: [{ roleId: role.id }] },
      },
    });
  };

  /** Full sign-in: password, first-time 2FA enrolment, cookie. */
  const signIn = async (email: string): Promise<Staff> => {
    const first = await http()
      .post('/api/v1/admin/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    let secret: string = first.body.enroll?.secret;
    if (first.body.step === 'totp') {
      const admin = await prisma.adminUser.findUniqueOrThrow({ where: { email } });
      secret = decryptSecret(admin.totpSecretEnc!, 'test-pepper-test-pepper-test-pepper-1234');
    }
    const verified = await http()
      .post('/api/v1/admin/auth/verify')
      .send({ challenge: first.body.challenge, code: await freshCode(secret) })
      .expect(200);
    const cookie = (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    return { email, cookie, secret };
  };

  const get = (s: Staff, path: string) =>
    http().get(`/api/v1/admin${path}`).set('Cookie', s.cookie);
  const send = (s: Staff, method: 'post' | 'put' | 'delete', path: string, totp?: string) => {
    const agent = http();
    const req = agent[method](`/api/v1/admin${path}`)
      .set('Cookie', s.cookie)
      .set('X-Davra-Admin', '1');
    return totp ? req.set('X-Admin-Totp', totp) : req;
  };

  describe('seed', () => {
    it('signs in with the password alone while ADMIN_REQUIRE_2FA is off', async () => {
      await createAdmin('solo@davra.test', 'super_admin');
      const config = app.get(ConfigService);
      const real = config.get.bind(config) as (key: string, opts?: unknown) => unknown;
      const spy = vi
        .spyOn(config, 'get')
        .mockImplementation(((key: string, opts?: unknown) =>
          key === 'ADMIN_REQUIRE_2FA' ? false : real(key, opts)) as never);
      try {
        const res = await http()
          .post('/api/v1/admin/auth/login')
          .send({ email: 'solo@davra.test', password: PASSWORD })
          .expect(200);
        expect(res.body.step).toBe('session');
        const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
        const me = await http().get('/api/v1/admin/auth/me').set('Cookie', cookie).expect(200);
        expect(me.body.twoFactor).toBe(false);
      } finally {
        spy.mockRestore();
      }
    });

    it('creates the 7 built-in roles with the expected reach', async () => {
      const roles = await prisma.role.findMany({ include: { permissions: true } });
      expect(roles.map((r) => r.code).sort()).toEqual([
        'analyst',
        'campaign_manager',
        'moderator',
        'prize_manager',
        'sponsor_manager',
        'sponsor_viewer',
        'super_admin',
      ]);
      const perms = (code: string) =>
        new Set(roles.find((r) => r.code === code)!.permissions.map((p) => p.permissionCode));
      const all = await prisma.permission.count();
      expect(perms('super_admin').size).toBe(all);
      expect(perms('analyst').has('users.read')).toBe(false); // no personal data
      expect(perms('moderator').has('moderation.write')).toBe(true);
      expect(perms('moderator').has('prizes.write')).toBe(false);
      expect(perms('prize_manager').has('vouchers.import')).toBe(true);
      expect(perms('campaign_manager').has('broadcast.write')).toBe(true);
    });

    it('creates the bootstrap Super Admin only once and rejects weak passwords', async () => {
      const first = await seedAdmin(prisma, { email: 'Boss@Davra.test', password: PASSWORD });
      const again = await seedAdmin(prisma, { email: 'other@davra.test', password: PASSWORD });
      expect(first.createdBootstrap).toBe(true);
      expect(again.createdBootstrap).toBe(false);
      const boss = await prisma.adminUser.findUniqueOrThrow({
        where: { email: 'boss@davra.test' },
      });
      expect(boss.mustChangePassword).toBe(true);
      expect(boss.passwordHash).not.toContain(PASSWORD);
      await prisma.adminUser.deleteMany();
      await expect(seedAdmin(prisma, { email: 'a@b.test', password: 'weak' })).rejects.toThrow(
        /too weak/,
      );
    });
  });

  describe('sign-in', () => {
    it('enrols 2FA on first sign-in and asks for a code afterwards', async () => {
      await createAdmin('first@davra.test', 'moderator');
      const s = await signIn('first@davra.test');
      const me = await get(s, '/auth/me').expect(200);
      expect(me.body.roles).toEqual(['moderator']);
      expect(me.body.permissions).toContain('moderation.write');
      const stored = await prisma.adminUser.findUniqueOrThrow({
        where: { email: 'first@davra.test' },
      });
      expect(stored.totpEnabledAt).not.toBeNull();
      expect(stored.totpSecretEnc).not.toContain(s.secret);

      const second = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email: 'first@davra.test', password: PASSWORD })
        .expect(200);
      expect(second.body.step).toBe('totp');
      expect(second.body.enroll).toBeUndefined();
    });

    it('never says whether the e-mail exists and locks after 5 failures', async () => {
      await createAdmin('lock@davra.test', 'analyst');
      const unknown = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email: 'nobody@davra.test', password: 'x' })
        .expect(401);
      const wrong = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email: 'lock@davra.test', password: 'x' })
        .expect(401);
      expect(unknown.body.error.code).toBe(wrong.body.error.code);
      for (let i = 0; i < 4; i++) {
        await http()
          .post('/api/v1/admin/auth/login')
          .send({ email: 'lock@davra.test', password: 'x' })
          .expect(401);
      }
      const locked = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email: 'lock@davra.test', password: PASSWORD })
        .expect(429);
      expect(locked.body.error.code).toBe('ADMIN_LOCKED');
      const events = await prisma.adminLoginEvent.findMany({ where: { success: false } });
      expect(events.length).toBeGreaterThanOrEqual(6);
    });

    it('rejects a wrong 2FA code and a replayed one', async () => {
      await createAdmin('totp@davra.test', 'analyst');
      const s = await signIn('totp@davra.test');
      const again = await http()
        .post('/api/v1/admin/auth/login')
        .send({ email: s.email, password: PASSWORD })
        .expect(200);
      await http()
        .post('/api/v1/admin/auth/verify')
        .send({ challenge: again.body.challenge, code: '000000' })
        .expect(401);
      // The code used at the first sign-in cannot be used again within its time step.
      await http()
        .post('/api/v1/admin/auth/verify')
        .send({ challenge: again.body.challenge, code: generateSync({ secret: s.secret }) })
        .expect(401);
    });

    it('forces a password change and then lets the admin in', async () => {
      await createAdmin('new@davra.test', 'moderator', true);
      const s = await signIn('new@davra.test');
      const blocked = await get(s, '/audit-logs').expect(403);
      expect(blocked.body.error.code).toBe('ADMIN_PASSWORD_CHANGE_REQUIRED');
      await send(s, 'post', '/auth/change-password')
        .send({ current: PASSWORD, next: 'weak' })
        .expect(400);
      await send(s, 'post', '/auth/change-password')
        .send({ current: PASSWORD, next: 'Brand-New-Pass-77' })
        .expect(204);
      const me = await get(s, '/auth/me').expect(200);
      expect(me.body.mustChangePassword).toBe(false);
    });

    it('signs out on logout, idle timeout and when the admin is disabled', async () => {
      await createAdmin('out@davra.test', 'analyst');
      const s = await signIn('out@davra.test');
      await get(s, '/auth/me').expect(200);
      await prisma.adminSession.updateMany({
        data: { lastSeenAt: new Date(Date.now() - 31 * 60_000) },
      });
      await get(s, '/auth/me').expect(401);

      const s2 = await signIn('out@davra.test');
      await send(s2, 'post', '/auth/logout').expect(204);
      await get(s2, '/auth/me').expect(401);

      const s3 = await signIn('out@davra.test');
      await prisma.adminUser.updateMany({ data: { status: 'disabled' } });
      await get(s3, '/auth/me').expect(401);
    });
  });

  describe('access control', () => {
    it('needs a session and the CSRF header for changes', async () => {
      await http().get('/api/v1/admin/admins').expect(401);
      await createAdmin('boss@davra.test', 'super_admin');
      const s = await signIn('boss@davra.test');
      await http()
        .put(`/api/v1/admin/admins/${randomId()}/status`)
        .set('Cookie', s.cookie)
        .send({ status: 'disabled' })
        .expect(403);
    });

    it('lets each role reach only its modules and logs refusals (13.4.1)', async () => {
      await createAdmin('mod@davra.test', 'moderator');
      await createAdmin('ana@davra.test', 'analyst');
      await createAdmin('boss@davra.test', 'super_admin');
      const mod = await signIn('mod@davra.test');
      const ana = await signIn('ana@davra.test');
      const boss = await signIn('boss@davra.test');

      await get(boss, '/admins').expect(200);
      await get(boss, '/audit-logs').expect(200);
      const refused = await get(mod, '/admins').expect(403);
      expect(refused.body.error.code).toBe('ADMIN_FORBIDDEN');
      await get(mod, '/audit-logs').expect(403);
      await get(ana, '/roles').expect(403);
      await get(ana, '/audit-logs').expect(403);

      const security = await prisma.auditLog.findMany({
        where: { kind: 'security', action: 'admin.forbidden' },
      });
      expect(security.length).toBe(4);
      expect(security[0]!.actorEmail).toBeTruthy();
    });
  });

  describe('critical actions and audit (13.4.2)', () => {
    it('asks for a fresh 2FA code and journals the change without secrets', async () => {
      await createAdmin('boss@davra.test', 'super_admin');
      const boss = await signIn('boss@davra.test');
      const body = {
        email: 'Cm@Davra.test',
        displayName: 'Campaign',
        password: PASSWORD,
        roleCodes: ['campaign_manager'],
      };

      const missing = await send(boss, 'post', '/admins').send(body).expect(403);
      expect(missing.body.error.code).toBe('REAUTH_REQUIRED');
      const wrong = await send(boss, 'post', '/admins', '123456').send(body).expect(403);
      expect(wrong.body.error.code).toBe('REAUTH_INVALID');

      const code = await freshCode(boss.secret);
      await send(boss, 'post', '/admins', code).send(body).expect(201);
      // The same code cannot confirm a second action.
      await send(boss, 'post', '/admins', code)
        .send({ ...body, email: 'x@davra.test' })
        .expect(403);

      const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: 'admin.create' } });
      expect(entry.actorEmail).toBe('boss@davra.test');
      expect(entry.after).toMatchObject({ email: 'cm@davra.test', roles: ['campaign_manager'] });
      expect(JSON.stringify(entry)).not.toContain(PASSWORD);
    });

    it('records role changes with the old and new value and signs the target out', async () => {
      await createAdmin('boss@davra.test', 'super_admin');
      const target = await createAdmin('t@davra.test', 'analyst');
      const boss = await signIn('boss@davra.test');
      const victim = await signIn('t@davra.test');

      await send(boss, 'put', `/admins/${target.id}/roles`, await freshCode(boss.secret))
        .send({ roleCodes: ['moderator'] })
        .expect(200);
      const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: 'admin.roles' } });
      expect(entry.before).toEqual(['analyst']);
      expect(entry.after).toEqual(['moderator']);
      await get(victim, '/auth/me').expect(401); // permissions changed, sign in again

      const me = await prisma.adminUser.findUniqueOrThrow({ where: { email: 'boss@davra.test' } });
      await send(boss, 'put', `/admins/${me.id}/roles`, await freshCode(boss.secret))
        .send({ roleCodes: ['analyst'] })
        .expect(400);
    });

    it('adds a generic audit row for any mutation that did not write its own', async () => {
      await createAdmin('boss@davra.test', 'super_admin');
      const boss = await signIn('boss@davra.test');
      await send(boss, 'post', '/auth/logout').expect(204);
      const rows = await prisma.auditLog.findMany({ where: { action: 'admin.logout' } });
      expect(rows).toHaveLength(1);
    });

    it('creates custom roles without code and protects built-ins', async () => {
      await createAdmin('boss@davra.test', 'super_admin');
      const boss = await signIn('boss@davra.test');
      await send(boss, 'post', '/roles', await freshCode(boss.secret))
        .send({ code: 'support', name: 'Support', permissions: ['users.read', 'moderation.read'] })
        .expect(201);
      const roles = await get(boss, '/roles').expect(200);
      const support = roles.body.find((r: { code: string }) => r.code === 'support');
      expect(support.permissions).toEqual(['moderation.read', 'users.read']);
      expect(support.isSystem).toBe(false);
      const moderator = roles.body.find((r: { code: string }) => r.code === 'moderator');
      await send(boss, 'delete', `/roles/${moderator.id}`, await freshCode(boss.secret)).expect(
        400,
      );
    });

    it('keeps the audit log append-only', async () => {
      await createAdmin('boss@davra.test', 'super_admin');
      const boss = await signIn('boss@davra.test');
      await send(boss, 'post', '/auth/logout').expect(204);
      await expect(prisma.auditLog.deleteMany()).rejects.toThrow();
      await expect(prisma.auditLog.updateMany({ data: { action: 'x' } })).rejects.toThrow();
    });
  });
});

function randomId(): string {
  return '00000000-0000-4000-8000-000000000000';
}
