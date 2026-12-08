import { type INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrizeAwardService } from '../src/modules/prizes/prize-award.service';
import { ReferralService } from '../src/modules/prizes/referral.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

describe('Prize anti-fraud and referral qualification (TZ 7.5)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let prizes: PrizesService;
  let award: PrizeAwardService;
  let referral: ReferralService;
  let settings: SettingsService;
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    prizes = app.get(PrizesService);
    award = app.get(PrizeAwardService);
    referral = app.get(ReferralService);
    settings = app.get(SettingsService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
  });
  afterAll(() => app.close());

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

  const DAY = 86_400_000;
  const grant = (prizeId: string, userId: string, key: string) =>
    award.award({ prizeId, userId, idempotencyKey: key, source: 'test' });
  const device = (userId: string, clientDeviceId: string, ipHash = `ip-${userId}`) =>
    prisma.userDevice.create({ data: { userId, clientDeviceId, ipHash } });
  const set = async (key: string, value: number) => {
    await settings.set(key, value);
    settings.invalidate();
  };

  it('many accounts on one device become suspicious and get no prizes', async () => {
    const p = await prize();
    await stock(p.id, 10);
    await open(p.id);
    const crowd = await Promise.all([person(), person(), person(), person()]);
    for (const u of crowd) await device(u.id, 'shared-device');
    // 4 accounts on one device, the limit is 3.
    await expect(grant(p.id, crowd[0]!.id, 'f1')).rejects.toMatchObject({
      response: { code: 'PRIZE_NOT_ELIGIBLE' },
    });
    expect(
      await prisma.userRestriction.count({ where: { userId: crowd[0]!.id, kind: 'suspicious' } }),
    ).toBe(1);
    expect((await prizes.inventory(p.id)).remaining).toBe(10);
    // The admin can raise the limit; a lifted restriction lets the account through.
    await set('prizes.max_accounts_per_device', 10);
    await prisma.userRestriction.updateMany({ data: { liftedAt: new Date() } });
    await expect(grant(p.id, crowd[0]!.id, 'f1')).resolves.toMatchObject({ repeated: false });
  });

  it('many accounts behind one IP are refused; ordinary households are not', async () => {
    const p = await prize();
    await stock(p.id, 10);
    await open(p.id);
    const family = await Promise.all([person(), person(), person()]);
    for (const [i, u] of family.entries()) await device(u.id, `d${i}`, 'home-ip');
    await expect(grant(p.id, family[0]!.id, 'i1')).resolves.toMatchObject({ repeated: false });
    await set('prizes.max_accounts_per_ip', 2);
    await expect(grant(p.id, family[1]!.id, 'i2')).rejects.toMatchObject({
      response: { code: 'PRIZE_NOT_ELIGIBLE' },
    });
  });

  it('one user gets one prize per sponsor per period; a repeat of the same award is not blocked', async () => {
    const starter = await prize({ code: 'starter' });
    const premium = await prize({
      code: 'premium',
      sponsorId: starter.sponsorId,
      inventory: { create: {} },
    });
    await stock(starter.id, 5);
    await stock(premium.id, 5);
    await open(starter.id);
    await open(premium.id);
    const user = await person();
    await grant(starter.id, user.id, 'p1');
    await expect(grant(premium.id, user.id, 'p2')).rejects.toMatchObject({
      response: { code: 'PRIZE_SPONSOR_LIMIT' },
    });
    await expect(grant(starter.id, user.id, 'p1')).resolves.toMatchObject({ repeated: true });
    await set('prizes.sponsor_period_cap', 2);
    await expect(grant(premium.id, user.id, 'p2')).resolves.toMatchObject({ repeated: false });
    // Another sponsor is not affected.
    const other = await prize({ code: 'other' });
    await stock(other.id, 1);
    await open(other.id);
    await set('prizes.sponsor_period_cap', 1);
    await expect(grant(other.id, user.id, 'p3')).resolves.toMatchObject({ repeated: false });
  });

  it('an invite counts only for a verified, clean person who played on enough different days', async () => {
    const inviter = await person();
    const invited = await person();
    await prisma.user.update({ where: { id: invited.id }, data: { signupRefUserId: inviter.id } });
    const author = await person();
    const quiz = async (n: number) =>
      prisma.quiz.create({
        data: {
          publicId: `rq${n}${String(Date.now()).slice(-6)}`,
          authorId: author.id,
          lang: 'uz',
          questionCount: 10,
          status: 'published',
        },
      });
    const q1 = await quiz(1);
    const q2 = await quiz(2);
    await prisma.quizAnswer.create({
      data: { quizId: q1.id, userId: invited.id, choices: [0], score: 1 },
    });
    await prisma.quizAnswer.create({
      data: { quizId: q2.id, userId: invited.id, choices: [0], score: 1 },
    });
    // Two answers on the same day are one day.
    expect(await referral.isQualified(invited.id)).toBe(false);
    await prisma.quizAnswer.updateMany({
      where: { quizId: q2.id },
      data: { createdAt: new Date(Date.now() - 2 * DAY) },
    });
    expect(await referral.isQualified(invited.id)).toBe(true);
    expect(await referral.qualifiedCount(inviter.id)).toBe(1);

    await prisma.userRestriction.create({
      data: { userId: invited.id, kind: 'suspicious', reason: 'x' },
    });
    expect(await referral.isQualified(invited.id)).toBe(false);
    expect(await referral.qualifiedCount(inviter.id)).toBe(0);

    const guest = await person(false);
    expect(await referral.isQualified(guest.id)).toBe(false);
  });
});
