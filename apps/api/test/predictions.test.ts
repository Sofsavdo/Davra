import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { XpService } from '../src/modules/game-engine/xp.service';
import { PredictionsService } from '../src/modules/predictions/predictions.service';
import { UserMergeService } from '../src/modules/users/user-merge.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

describe('TAXMIN predictions (TZ 4.7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let svc: PredictionsService;
  let xp: XpService;
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    svc = app.get(PredictionsService);
    xp = app.get(XpService);
  });
  beforeEach(() => resetState(app));
  afterAll(() => app.close());

  const person = async () => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `tx${String(n).padStart(6, '0')}`, displayName: `T${n}` },
    });
  };
  const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
  const make = async (closesAt = hours(2), xpReward = 30) => {
    const { publicId } = await svc.create({
      titles: { uz: 'Kim yutadi?', ru: 'Кто победит?' },
      options: [{ uz: 'Pakhtakor', ru: 'Пахтакор' }, { uz: 'Nasaf' }, { uz: 'Durang' }],
      closesAt,
      xpReward,
    });
    const view = (await svc.list(undefined, 'uz')).find((e) => e.publicId === publicId)!;
    return { publicId, options: view.options.map((o) => o.id) };
  };

  it('shows the event in the viewer language and hides pick counts while open', async () => {
    const { publicId } = await make();
    const ru = (await svc.list(undefined, 'ru')).find((e) => e.publicId === publicId)!;
    expect(ru.title).toBe('Кто победит?');
    expect(ru.options[0]!.label).toBe('Пахтакор');
    expect(ru.options[1]!.label).toBe('Nasaf');
    expect(ru.options.every((o) => o.picks === null)).toBe(true);
    expect(ru.correctOptionId).toBeNull();
  });

  it('takes one unchangeable pick per person and refuses after the deadline', async () => {
    const u = await person();
    const { publicId, options } = await make();
    await svc.pick(u.id, publicId, options[0]!);
    await expect(svc.pick(u.id, publicId, options[1]!)).rejects.toMatchObject({
      response: { code: 'PREDICTION_PICKED' },
    });
    await expect(
      svc.pick((await person()).id, publicId, options[0]!, hours(3)),
    ).rejects.toMatchObject({
      response: { code: 'PREDICTION_CLOSED' },
    });
    const mine = (await svc.list(u.id, 'uz')).find((e) => e.publicId === publicId)!;
    expect(mine.myOptionId).toBe(options[0]);
  });

  it('pays XP once to the right picks and shows counts after the result', async () => {
    const [a, b, c] = [await person(), await person(), await person()];
    const { publicId, options } = await make(hours(2), 40);
    await svc.pick(a!.id, publicId, options[0]!);
    await svc.pick(b!.id, publicId, options[0]!);
    await svc.pick(c!.id, publicId, options[1]!);
    expect(await svc.resolve(publicId, options[0]!)).toEqual({ resolved: true, granted: 2 });
    expect(await svc.resolve(publicId, options[0]!)).toEqual({ resolved: true, granted: 0 });
    expect((await xp.summary(a!.id)).xpTotal).toBe(40);
    expect((await xp.summary(c!.id)).xpTotal).toBe(0);
    await expect(svc.resolve(publicId, options[1]!)).rejects.toMatchObject({
      response: { code: 'PREDICTION_FINAL' },
    });
    const view = (await svc.list(a!.id, 'uz')).find((e) => e.publicId === publicId)!;
    expect(view.phase).toBe('resolved');
    expect(view.correctOptionId).toBe(options[0]);
    expect(view.options.map((o) => o.picks)).toEqual([2, 1, 0]);
  });

  it('a cancelled event pays nothing and takes no more picks', async () => {
    const u = await person();
    const { publicId, options } = await make();
    await svc.pick(u.id, publicId, options[0]!);
    await svc.cancel(publicId);
    await expect(svc.resolve(publicId, options[0]!)).rejects.toMatchObject({
      response: { code: 'PREDICTION_FINAL' },
    });
    await expect(svc.pick((await person()).id, publicId, options[0]!)).rejects.toMatchObject({
      response: { code: 'PREDICTION_CLOSED' },
    });
    expect((await xp.summary(u.id)).xpTotal).toBe(0);
  });

  it('validates admin input', async () => {
    await expect(
      svc.create({
        titles: { ru: 'x' },
        options: [{ uz: 'a' }, { uz: 'b' }],
        closesAt: hours(1),
        xpReward: 10,
      }),
    ).rejects.toMatchObject({ response: { code: 'PREDICTION_TEXT' } });
    await expect(
      svc.create({ titles: { uz: 'x' }, options: [{ uz: 'a' }], closesAt: hours(1), xpReward: 10 }),
    ).rejects.toMatchObject({ response: { code: 'PREDICTION_OPTIONS' } });
    await expect(
      svc.create({
        titles: { uz: 'x' },
        options: [{ uz: 'a' }, { uz: 'b' }],
        closesAt: hours(-1),
        xpReward: 10,
      }),
    ).rejects.toMatchObject({ response: { code: 'PREDICTION_DEADLINE' } });
    await expect(
      svc.create({
        titles: { uz: 'x' },
        options: [{ uz: 'a' }, { uz: 'b' }],
        closesAt: hours(1),
        xpReward: 0,
      }),
    ).rejects.toMatchObject({ response: { code: 'PREDICTION_XP' } });
  });

  it('a guest-to-Telegram merge keeps one pick per event', async () => {
    const [from, to] = [await person(), await person()];
    const e1 = await make();
    const e2 = await make();
    await svc.pick(from.id, e1.publicId, e1.options[0]!);
    await svc.pick(to.id, e1.publicId, e1.options[1]!);
    await svc.pick(from.id, e2.publicId, e2.options[2]!);
    await prisma.$transaction((tx) => app.get(UserMergeService).merge(tx, from.id, to.id));
    const picks = await prisma.predictionPick.findMany({ where: { userId: to.id } });
    expect(picks).toHaveLength(2);
    expect(picks.find((p) => p.optionId === e1.options[1])).toBeTruthy();
  });

  it('serves the public list over HTTP without any answer leak while open', async () => {
    await make();
    const res = await request(app.getHttpServer()).get('/api/v1/predictions?lang=uz').expect(200);
    expect(res.body).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(/correctOptionId":"/);
  });
});
