import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MilestonesService } from '../src/modules/milestones/milestones.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}

describe('Platform milestones (TZ 2.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let settings: SettingsService;
  let milestones: MilestonesService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    settings = app.get(SettingsService);
    milestones = app.get(MilestonesService);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
  });
  afterAll(() => app.close());

  const guest = async (name: string): Promise<Guest> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken };
  };

  it('does nothing before the threshold, then rewards exactly the Nth player once', async () => {
    await settings.set('milestones.thresholds', '3');
    const a = await guest('Birinchi');
    await guest('Ikkinchi');
    expect(await milestones.check()).toEqual({ awarded: 0 });
    const c = await guest('Uchinchi');
    await guest('Toʻrtinchi');

    expect(await milestones.check()).toEqual({ awarded: 1 });
    expect(await milestones.check()).toEqual({ awarded: 0 });
    const mine = await http()
      .get('/api/v1/milestones/mine')
      .set({ Authorization: `Bearer ${c.token}` })
      .expect(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0]).toMatchObject({ milestone: 3, playerNumber: 3, displayName: 'Uchinchi' });
    const none = await http()
      .get('/api/v1/milestones/mine')
      .set({ Authorization: `Bearer ${a.token}` })
      .expect(200);
    expect(none.body).toEqual([]);

    // The card is public (it is shared), and shows only the public name.
    const pub = await http().get(`/api/v1/milestones/${mine.body[0].publicId}`).expect(200);
    expect(pub.body).toMatchObject({ milestone: 3, displayName: 'Uchinchi' });
    expect(JSON.stringify(pub.body)).not.toContain(c.id);
    await http().get('/api/v1/milestones/AAAAAAAAAA').expect(404);

    // The winner is told once.
    const notes = await prisma.notification.findMany({
      where: { userId: c.id, kind: 'milestone_reached' },
    });
    expect(notes).toHaveLength(1);
  });

  it('awards several thresholds reached at once and ignores blocked accounts', async () => {
    await settings.set('milestones.thresholds', '1,2');
    const a = await guest('A');
    const b = await guest('B');
    await prisma.user.update({ where: { id: a.id }, data: { status: 'blocked' } });
    // Only B is active: the 1st active player is B, the 2nd does not exist yet.
    expect(await milestones.check()).toEqual({ awarded: 1 });
    const award = await prisma.milestoneAward.findUniqueOrThrow({ where: { milestone: 1 } });
    expect(award.userId).toBe(b.id);
  });
});
