import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { offerUrl } from '../src/modules/instagram/instagram.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

describe('Instagram follow offer (TZ 5.1)', () => {
  let app: INestApplication;
  let settings: SettingsService;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    settings = app.get(SettingsService);
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
  });
  afterAll(async () => {
    // The test database is shared with the e2e run: leave the offer off.
    await prisma.systemSetting.deleteMany({ where: { key: 'instagram.follow_url' } });
    await app.close();
  });

  const guest = async () => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name: 'Mehmon', acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { Authorization: `Bearer ${res.body.accessToken}` };
  };

  it('accepts only plain instagram.com links', () => {
    expect(offerUrl('https://www.instagram.com/davra.uz/')).toBe(
      'https://www.instagram.com/davra.uz/',
    );
    expect(offerUrl('http://instagram.com/x')).toBeNull();
    expect(offerUrl('https://evil.com/instagram.com/x')).toBeNull();
    expect(offerUrl('javascript:alert(1)')).toBeNull();
    expect(offerUrl('')).toBeNull();
  });

  it('is off until the owner sets a link, then offered once and never rewarded', async () => {
    const a = await guest();
    expect((await http().get('/api/v1/instagram-offer').set(a).expect(200)).body).toEqual({
      url: null,
      done: true,
      sponsored: false,
    });

    await settings.set('instagram.follow_url', 'https://www.instagram.com/davra.uz/');
    expect((await http().get('/api/v1/instagram-offer').set(a).expect(200)).body).toEqual({
      url: 'https://www.instagram.com/davra.uz/',
      done: false,
      sponsored: false,
    });
    const xpBefore = await prisma.xpTransaction.count();
    expect((await http().post('/api/v1/instagram-offer/click').set(a).expect(200)).body.done).toBe(
      true,
    );
    await http().post('/api/v1/instagram-offer/click').set(a).expect(200);
    expect((await http().get('/api/v1/instagram-offer').set(a).expect(200)).body.done).toBe(true);
    expect(await prisma.instagramOffer.count()).toBe(1);
    expect(await prisma.xpTransaction.count()).toBe(xpBefore);
  });
  it('offers a running sponsor campaign’s own Instagram page first, and records which one', async () => {
    await settings.set('instagram.follow_url', 'https://www.instagram.com/davra.uz/');
    const sponsor = await prisma.sponsor.create({
      data: {
        name: 'S',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
    const campaign = await prisma.campaign.create({
      data: {
        sponsorId: sponsor.id,
        format: 'ad_slot',
        name: 'C',
        status: 'active',
        quantity: 1000,
        unit: 'per_1000',
        priceUzs: 1000,
        startsAt: new Date(Date.now() - 3_600_000),
        endsAt: new Date(Date.now() + 3_600_000),
        createdBy: sponsor.id,
        creative: {
          title: 'T',
          text: 'Text',
          instagramUrl: 'https://www.instagram.com/sellzen.uz/',
        },
      },
    });
    const a = await guest();
    expect((await http().get('/api/v1/instagram-offer').set(a).expect(200)).body).toEqual({
      url: 'https://www.instagram.com/sellzen.uz/',
      done: false,
      sponsored: true,
    });
    await http().post('/api/v1/instagram-offer/click').set(a).expect(200);
    expect((await prisma.instagramOffer.findFirstOrThrow()).campaignId).toBe(campaign.id);

    // A paused campaign falls back to the platform page.
    await prisma.campaign.update({ where: { id: campaign.id }, data: { status: 'paused' } });
    const b = await guest();
    expect((await http().get('/api/v1/instagram-offer').set(b).expect(200)).body).toMatchObject({
      url: 'https://www.instagram.com/davra.uz/',
      sponsored: false,
    });
  });
});
