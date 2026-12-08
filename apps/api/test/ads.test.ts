import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdsService } from '../src/modules/ads/ads.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

describe('Ad slots (TZ 5: in-game ad, max 2 per session)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(() => resetState(app));
  afterAll(() => app.close());

  const campaign = async (
    name: string,
    over: {
      quantity?: number;
      langs?: string[];
      status?: 'active' | 'paused';
      linkUrl?: string;
    } = {},
  ) => {
    const sponsor = await prisma.sponsor.create({
      data: {
        name,
        contactName: 'A',
        phone: '+998901234567',
        email: `${name.toLowerCase()}@x.test`,
        status: 'approved',
      },
    });
    return prisma.campaign.create({
      data: {
        sponsorId: sponsor.id,
        format: 'ad_slot',
        name,
        status: over.status ?? 'active',
        quantity: over.quantity ?? 1000,
        unit: 'per_1000',
        priceUzs: 20000,
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 86_400_000),
        audience: over.langs ? { langs: over.langs } : {},
        creative: {
          title: name,
          text: `Reklama matni ${name}`,
          linkUrl: over.linkUrl ?? 'https://sellzen.uz/promo',
        },
        createdBy: sponsor.id,
      },
    });
  };
  const slot = (session: string, lang = 'uz') =>
    http().get('/api/v1/ads/slot').query({ placement: 'home', session, lang });

  it('serves a running ad without a login and caps a session at two', async () => {
    await campaign('Sellzen');
    const s = 'session-aaaaaaaa';
    const a = await slot(s).expect(200);
    const b = await slot(s).expect(200);
    const c = await slot(s).expect(200);
    expect(a.body.ad).toMatchObject({ title: 'Sellzen', hasLink: true });
    expect(b.body.ad).not.toBeNull();
    expect(c.body.ad).toBeNull();
    // Another session gets its own two.
    expect((await slot('session-bbbbbbbb')).body.ad).not.toBeNull();
    // The answer never exposes the sponsor's raw link or any user data.
    expect(JSON.stringify(a.body)).not.toContain('sellzen.uz');
  });

  it('serves nothing for paused campaigns or other languages', async () => {
    await campaign('Paused', { status: 'paused' });
    await campaign('RuOnly', { langs: ['ru'] });
    expect((await slot('session-cccccccc', 'uz')).body.ad).toBeNull();
    expect((await slot('session-dddddddd', 'ru')).body.ad).toMatchObject({ title: 'RuOnly' });
  });

  it('rotates fairly: the least delivered campaign goes first', async () => {
    const first = await campaign('One', { quantity: 100 });
    await campaign('Two', { quantity: 100 });
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) seen.push((await slot(`session-rot${i}xxxx`)).body.ad.title);
    expect(seen.filter((t) => t === 'One')).toHaveLength(2);
    expect(seen.filter((t) => t === 'Two')).toHaveLength(2);
    expect(first.id).toBeTruthy();
  });

  it('finishes the campaign when the ordered impressions are delivered', async () => {
    const c = await campaign('Small', { quantity: 3 });
    for (let i = 0; i < 5; i += 1) await slot(`session-fin${i}xxxx`);
    const report = await app.get(AdsService).report(c.id);
    expect(report.impressions).toBe(3);
    expect((await prisma.campaign.findUniqueOrThrow({ where: { id: c.id } })).status).toBe(
      'finished',
    );
  });

  it('counts a click once a minute per visitor and redirects to the sponsor', async () => {
    const c = await campaign('Clicky');
    await slot('session-clickxxxx');
    const res = await http().get(`/api/v1/ads/c/${c.id}`).expect(302);
    expect(res.headers.location).toBe('https://sellzen.uz/promo');
    await http().get(`/api/v1/ads/c/${c.id}`).expect(302); // same visitor, same minute
    const report = await app.get(AdsService).report(c.id);
    expect(report).toMatchObject({ impressions: 1, clicks: 1, ctr: 100 });
    await http().get('/api/v1/ads/c/00000000-0000-4000-8000-000000000000').expect(404);
  });

  it('rejects malformed requests', async () => {
    await http()
      .get('/api/v1/ads/slot')
      .query({ placement: 'x', session: 'short', lang: 'uz' })
      .expect(400);
  });
});
