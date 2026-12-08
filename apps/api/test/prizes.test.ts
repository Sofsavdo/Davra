import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { VoucherAssignmentService } from '../src/modules/prizes/voucher-assignment.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';
interface Staff {
  cookie: string;
  secret: string;
}

describe('Prizes and vouchers (TZ 6, 13.3.4, 13.3.5, 13.3.7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  let prizes: PrizesService;
  let assignment: VoucherAssignmentService;
  const http = () => request(app.getHttpServer());
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
    prizes = app.get(PrizesService);
    assignment = app.get(VoucherAssignmentService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
  });
  afterAll(() => app.close());

  const signIn = async (roleCode = 'super_admin', sponsorId?: string): Promise<Staff> => {
    const email = `${roleCode}${sponsorId ? `-${sponsorId.slice(0, 8)}` : ''}@davra.test`;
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
  const adminPost = (s: Staff, path: string, body?: object, totp?: string) => {
    let r = http().post(`/api/v1/admin${path}`).set('Cookie', s.cookie).set('X-Davra-Admin', '1');
    if (totp) r = r.set('X-Admin-Totp', totp);
    return body ? r.send(body) : r;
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
  const prize = async (over: Record<string, unknown> = {}) => {
    const s = await sponsor();
    n += 1;
    return prisma.prize.create({
      data: {
        sponsorId: s.id,
        code: `p${n}`,
        name: `Prize ${n}`,
        validityDays: 30,
        limitMode: 'manual',
        dailyMax: 1000,
        inventory: { create: {} },
        ...over,
      },
    });
  };
  const stock = async (prizeId: string, count: number) => {
    const csv = [
      'code',
      ...Array.from({ length: count }, (_, i) => `CODE-${prizeId.slice(0, 4)}-${i + 1}`),
    ].join('\n');
    return prizes.importCsv(prizeId, 'codes.csv', csv, null);
  };
  const person = async (verified = true) => {
    n += 1;
    return prisma.user.create({
      data: {
        publicId: `pz${String(n).padStart(6, '0')}`,
        displayName: `U${n}`,
        isTelegramVerified: verified,
        lastActiveAt: new Date(),
      },
    });
  };
  const open = (prizeId: string, limit = 1000) =>
    prizes.setTodayLimit(prizeId, limit, '00000000-0000-4000-8000-000000000000');
  const give = (prizeId: string, userId: string, key: string) =>
    assignment.assign({ prizeId, userId, idempotencyKey: key, source: 'test' });

  it('imports codes from CSV, rejects duplicates and invalid rows, and stores no code in clear', async () => {
    const p = await prize();
    const first = await prizes.importCsv(
      p.id,
      'a.csv',
      'code\nAAA\nBBB\nAAA\nCCC\nhas space\n',
      null,
    );
    expect(first).toMatchObject({ imported: 3, duplicates: 1, invalid: 1 });
    const second = await prizes.importCsv(p.id, 'b.csv', 'BBB\nDDD\n', null);
    expect(second).toMatchObject({ imported: 1, duplicates: 1 });
    expect(await prizes.inventory(p.id)).toMatchObject({ total: 4, remaining: 4 });
    const raw = await prisma.voucher.findMany({ where: { prizeId: p.id } });
    expect(raw.map((v) => v.codeEnc).join()).not.toMatch(/AAA|BBB|CCC|DDD/);
    expect(await prisma.voucherEvent.count({ where: { toStatus: 'available' } })).toBe(4);
  });

  it('the import endpoint needs the second confirmation and the import permission', async () => {
    const boss = await signIn();
    const p = await prize();
    await adminPost(boss, `/prizes/${p.id}/vouchers/import`, {
      filename: 'x.csv',
      csv: 'A1\nA2',
    }).expect(403);
    const res = await adminPost(
      boss,
      `/prizes/${p.id}/vouchers/import`,
      { filename: 'x.csv', csv: 'A1\nA2' },
      await code(boss),
    ).expect(200);
    expect(res.body).toMatchObject({ imported: 2 });
    expect(await prisma.auditLog.count({ where: { action: 'voucher.import' } })).toBe(1);
    const mod = await signIn('moderator');
    await adminPost(
      mod,
      `/prizes/${p.id}/vouchers/import`,
      { filename: 'x.csv', csv: 'Z' },
      await code(mod),
    ).expect(403);
  });

  it('a guest (not Telegram-verified) cannot get a prize (13.3.7)', async () => {
    const p = await prize();
    await stock(p.id, 3);
    await open(p.id);
    const guest = await person(false);
    await expect(give(p.id, guest.id, 'k-guest')).rejects.toMatchObject({
      response: { code: 'PRIZE_TELEGRAM_REQUIRED' },
    });
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 3 });
  });

  it('assigns once per idempotency key and reveals the code only to its owner', async () => {
    const p = await prize();
    await stock(p.id, 3);
    await open(p.id);
    const user = await person();
    const other = await person();
    const a = await give(p.id, user.id, 'camp1:user:week1');
    const again = await give(p.id, user.id, 'camp1:user:week1');
    expect(again).toMatchObject({ voucherId: a.voucherId, repeated: true });
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 2, assigned: 1 });
    await expect(give(p.id, other.id, 'camp1:user:week1')).rejects.toMatchObject({
      response: { code: 'IDEMPOTENCY_MISMATCH' },
    });

    await expect(assignment.reveal(a.voucherId, other.id)).rejects.toMatchObject({
      response: { code: 'VOUCHER_NOT_FOUND' },
    });
    const shown = await assignment.reveal(a.voucherId, user.id);
    expect(shown.code).toMatch(/^CODE-/);
    expect((await prisma.voucher.findUniqueOrThrow({ where: { id: a.voucherId } })).status).toBe(
      'delivered',
    );
    const events = await prisma.voucherEvent.findMany({
      where: { voucherId: a.voucherId },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((e) => e.toStatus)).toEqual(['available', 'assigned', 'delivered']);
    // validity comes from the prize (Starter 30 days)
    const days = (a.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
  });

  it('1 000 parallel requests never give one code to two people and never overdraw stock (13.3.4, 13.3.5)', async () => {
    const p = await prize();
    await stock(p.id, 100);
    await open(p.id, 5000);
    await prisma.$executeRaw`
      INSERT INTO users (id, public_id, display_name, lang, status, is_telegram_verified, last_active_at, created_at, updated_at)
      SELECT gen_random_uuid(), 'par' || lpad(g::text, 5, '0'), 'P' || g, 'uz', 'active', true, now(), now(), now()
      FROM generate_series(1, 1000) g`;
    const users = await prisma.user.findMany({
      where: { publicId: { startsWith: 'par' } },
      select: { id: true },
    });
    expect(users).toHaveLength(1000);
    const results = await Promise.allSettled(users.map((u) => give(p.id, u.id, `par:${u.id}`)));
    const ok = results.filter((r) => r.status === 'fulfilled');
    expect(ok).toHaveLength(100);
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(
      failed.every(
        (f) => (f.reason as { response?: { code?: string } }).response?.code === 'OUT_OF_STOCK',
      ),
    ).toBe(true);
    const assigned = await prisma.voucher.findMany({
      where: { prizeId: p.id, status: 'assigned' },
      select: { id: true, userId: true },
    });
    expect(assigned).toHaveLength(100);
    expect(new Set(assigned.map((v) => v.id)).size).toBe(100);
    expect(new Set(assigned.map((v) => v.userId)).size).toBe(100);
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 0, total: 100 });
    expect(await prisma.auditLog.count({ where: { action: 'prize.out_of_stock' } })).toBe(1);
  }, 120_000);

  it('the database refuses a negative stock and journal edits', async () => {
    const p = await prize();
    await stock(p.id, 1);
    await expect(
      prisma.$executeRaw`UPDATE prize_inventory SET remaining = -1 WHERE prize_id = ${p.id}::uuid`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`UPDATE prize_inventory SET remaining = total + 1 WHERE prize_id = ${p.id}::uuid`,
    ).rejects.toThrow();
    await expect(prisma.$executeRaw`UPDATE voucher_events SET reason = 'x'`).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.$executeRaw`DELETE FROM voucher_events`).rejects.toThrow(/append-only/);
  });

  it('the daily limit works per prize type; manual mode waits for the admin', async () => {
    const starter = await prize({ code: 'starter' });
    const vip = await prize({ code: 'vip' });
    await stock(starter.id, 10);
    await stock(vip.id, 10);
    const users = await Promise.all([person(), person(), person(), person()]);

    // Manual mode without a confirmed number: nothing is given yet.
    await expect(give(starter.id, users[0]!.id, 's0')).rejects.toMatchObject({
      response: { code: 'DAILY_LIMIT_REACHED' },
    });
    await open(starter.id, 3);
    await open(vip.id, 1);
    await give(starter.id, users[0]!.id, 's1');
    await give(starter.id, users[1]!.id, 's2');
    await give(starter.id, users[2]!.id, 's3');
    await expect(give(starter.id, users[3]!.id, 's4')).rejects.toMatchObject({
      response: { code: 'DAILY_LIMIT_REACHED' },
    });
    await give(vip.id, users[0]!.id, 'v1');
    await expect(give(vip.id, users[1]!.id, 'v2')).rejects.toMatchObject({
      response: { code: 'DAILY_LIMIT_REACHED' },
    });
  });

  it('auto mode computes the day limit once from active players, stock and the maximum', async () => {
    const p = await prize({
      limitMode: 'auto',
      kCoef: 0.5,
      dailyMax: 3,
      dailyMin: 0,
      endsOn: new Date(Date.now() + 86_400_000 * 30),
    });
    await stock(p.id, 100);
    const users = await Promise.all(Array.from({ length: 10 }, () => person()));
    // 10 active × 0.5 = 5, stock 100 / 31 days ≈ 4, maximum 3 → 3
    await give(p.id, users[0]!.id, 'a0');
    const stored = await prisma.prizeDailyLimit.findFirstOrThrow({ where: { prizeId: p.id } });
    expect(stored).toMatchObject({ dailyLimit: 3, mode: 'auto' });
    await give(p.id, users[1]!.id, 'a1');
    await give(p.id, users[2]!.id, 'a2');
    await expect(give(p.id, users[3]!.id, 'a3')).rejects.toMatchObject({
      response: { code: 'DAILY_LIMIT_REACHED' },
    });
  });

  it('revoking an unused voucher removes it from stock; a final voucher cannot be revoked', async () => {
    const p = await prize();
    await stock(p.id, 2);
    await open(p.id);
    const user = await person();
    const a = await give(p.id, user.id, 'r1');
    const free = await prisma.voucher.findFirstOrThrow({
      where: { prizeId: p.id, status: 'available' },
    });
    await prizes.revoke(free.id, '00000000-0000-4000-8000-000000000000', 'bad batch');
    expect(await prizes.inventory(p.id)).toMatchObject({ total: 1, remaining: 0, revoked: 1 });
    await prizes.revoke(a.voucherId, '00000000-0000-4000-8000-000000000000', 'fraud');
    await expect(
      prizes.revoke(a.voucherId, '00000000-0000-4000-8000-000000000000', 'again'),
    ).rejects.toMatchObject({ response: { code: 'VOUCHER_FINAL' } });
  });

  it('the user can list their prizes without codes and reveal through the API', async () => {
    const p = await prize();
    await stock(p.id, 1);
    await open(p.id);
    const reg = await http()
      .post('/api/v1/auth/guest')
      .send({ name: 'Ali', acceptTerms: true, deviceId: crypto.randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    const me = reg.body.user.id as string;
    const token = reg.body.accessToken as string;
    // A guest is refused even through a (future) winner flow.
    await expect(give(p.id, me, 'g1')).rejects.toMatchObject({
      response: { code: 'PRIZE_TELEGRAM_REQUIRED' },
    });
    await prisma.user.update({ where: { id: me }, data: { isTelegramVerified: true } });
    const a = await give(p.id, me, 'g2');
    const list = await http()
      .get('/api/v1/me/prizes')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(list.body.items[0]).toMatchObject({ id: a.voucherId, status: 'assigned' });
    expect(JSON.stringify(list.body)).not.toContain('CODE-');
    const shown = await http()
      .post(`/api/v1/me/prizes/${a.voucherId}/reveal`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(shown.body.code).toMatch(/^CODE-/);
  });

  it('staff list the vouchers of a prize without codes and can mark one as used', async () => {
    const boss = await signIn();
    const p = await prize();
    await stock(p.id, 2);
    await open(p.id);
    const user = await person();
    const won = await give(p.id, user.id, 'v-list');
    const res = await http()
      .get(`/api/v1/admin/prizes/${p.id}/vouchers`)
      .set('Cookie', boss.cookie)
      .expect(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items.find((v: { id: string }) => v.id === won.voucherId)).toMatchObject({
      status: 'assigned',
      user: { publicId: user.publicId },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/CODE-/);
    const only = await http()
      .get(`/api/v1/admin/prizes/${p.id}/vouchers?status=available`)
      .set('Cookie', boss.cookie)
      .expect(200);
    expect(only.body.items).toHaveLength(1);
  });

  it('a sponsor sees only counts for its own prizes, with an out-of-stock flag and no personal data', async () => {
    const mine = await prize({ code: 'mine' });
    const theirs = await prize({ code: 'theirs' });
    await stock(mine.id, 1);
    await stock(theirs.id, 5);
    await open(mine.id);
    const user = await person();
    await give(mine.id, user.id, 'sp1');
    const manager = await signIn('sponsor_manager', mine.sponsorId);
    const res = await http()
      .get('/api/v1/cabinet/prizes')
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      name: mine.name,
      total: 1,
      remaining: 0,
      assigned: 1,
      outOfStock: true,
    });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(user.publicId);
    expect(text).not.toContain(theirs.name);
    // The staff-side voucher list stays closed to sponsors.
    await http()
      .get(`/api/v1/admin/prizes/${mine.id}/vouchers`)
      .set('Cookie', manager.cookie)
      .expect(403);
  });
});
