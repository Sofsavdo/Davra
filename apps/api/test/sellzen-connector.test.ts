import { type INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { hmacSha256 } from '../src/common/crypto';
import { open } from '../src/common/secret-box';
import { buildActivationUrl } from '../src/modules/prizes/deep-link';
import { PrizeLifecycleService } from '../src/modules/prizes/prize-lifecycle.service';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { SellzenConnectorService } from '../src/modules/prizes/sellzen-connector.service';
import { VoucherAssignmentService } from '../src/modules/prizes/voucher-assignment.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

const PEPPER = process.env.TOKEN_PEPPER ?? 'test-pepper-test-pepper-test-pepper-1234';
const URL = 'https://sellzen.test';
const KEY = 'k'.repeat(32);

describe('Sellzen connector (TZ 6.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let connector: SellzenConnectorService;
  let prizes: PrizesService;
  let assignment: VoucherAssignmentService;
  let lifecycle: PrizeLifecycleService;
  let counter = 0;
  const fetchMock = vi.fn();

  beforeAll(async () => {
    process.env.SELLZEN_API_URL = URL;
    process.env.SELLZEN_PARTNER_KEY = KEY;
    app = await createTestApp();
    prisma = app.get(PrismaService);
    connector = app.get(SellzenConnectorService);
    prizes = app.get(PrizesService);
    assignment = app.get(VoucherAssignmentService);
    lifecycle = app.get(PrizeLifecycleService);
  });
  beforeEach(async () => {
    await resetState(app);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    counter = 0;
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.SELLZEN_API_URL;
    delete process.env.SELLZEN_PARTNER_KEY;
    await app.close();
  });

  const prize = async (validityDays = 30) => {
    const sponsor = await prisma.sponsor.create({
      data: {
        name: 'Sellzen',
        contactName: 'A',
        phone: '+998901234567',
        email: 's@x.test',
        status: 'approved',
      },
    });
    return prisma.prize.create({
      data: {
        sponsorId: sponsor.id,
        code: 'starter',
        name: 'Starter',
        validityDays,
        limitMode: 'manual',
        dailyMax: 100,
        inventory: { create: {} },
      },
    });
  };
  const reply = (codes: string[], days: number, over: Record<string, unknown> = {}) =>
    ({
      ok: true,
      status: 200,
      json: async () => ({ batchId: 'x', prize: 'starter', days, codes, replay: false, ...over }),
    }) as Response;
  const codes = (n: number) =>
    Array.from({ length: n }, () => `SZ${String((counter += 1)).padStart(6, '0')}`);
  const connected = async (over: { minStock?: number; batchSize?: number } = {}) => {
    const p = await prize();
    await connector.configure(p.id, {
      tier: 'starter',
      minStock: over.minStock ?? 0,
      batchSize: over.batchSize ?? 20,
    });
    return p;
  };

  it('is off until the Sellzen address and key are set', async () => {
    delete process.env.SELLZEN_PARTNER_KEY;
    const p = await prize();
    await expect(
      connector.configure(p.id, { tier: 'starter', minStock: 0, batchSize: 5 }),
    ).rejects.toMatchObject({
      response: { code: 'CONNECTOR_OFF' },
    });
    process.env.SELLZEN_PARTNER_KEY = KEY;
  });

  it('connecting makes the activation link and a secret nobody sees', async () => {
    const p = await connected();
    const stored = await prisma.prize.findUniqueOrThrow({ where: { id: p.id } });
    expect(stored).toMatchObject({ connector: 'sellzen', connectorTier: 'starter' });
    expect(stored.webhookSecretEnc).toBeTruthy();
    expect(buildActivationUrl(stored.deepLinkTemplate, 'AB12')).toBe(
      'https://sellzen.test/?promo=AB12&utm_source=davra&utm_campaign=starter#/pricing',
    );
  });

  it('orders a batch with the prize validity as days and imports the codes into stock', async () => {
    const p = await connected();
    const list = codes(3);
    fetchMock.mockResolvedValueOnce(reply(list, 30));
    const result = await connector.replenish(p.id, 3, null);
    expect(result).toMatchObject({ imported: 3, duplicates: 0 });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${URL}/api/partner/davra/codes`);
    expect(init.headers['x-partner-key']).toBe(KEY);
    const body = JSON.parse(init.body);
    const stored = await prisma.prize.findUniqueOrThrow({ where: { id: p.id } });
    expect(body).toMatchObject({
      prize: 'starter',
      count: 3,
      days: 30,
      callbackUrl: `https://davra.test/api/v1/webhooks/prizes/${p.id}/redeemed`,
      webhookSecret: open(stored.webhookSecretEnc!, PEPPER, 'prize-webhook-secret'),
    });
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 3 });
    expect(await prisma.connectorBatch.findFirstOrThrow()).toMatchObject({
      status: 'imported',
      imported: 3,
      id: body.batchId,
    });
  });

  it('a failed order is retried with the same id and never double-imports', async () => {
    const p = await connected();
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ error: 'down' }),
    } as Response);
    await expect(connector.replenish(p.id, 2, null)).rejects.toMatchObject({
      response: { code: 'SELLZEN_FAILED' },
    });
    const failed = await prisma.connectorBatch.findFirstOrThrow();
    expect(failed.status).toBe('failed');

    const list = codes(2);
    fetchMock.mockResolvedValueOnce(reply(list, 30, { replay: true }));
    await connector.replenish(p.id, 5, null); // the old order (2) is retried, not a new one (5)
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({
      batchId: failed.id,
      count: 2,
    });
    expect(await prisma.connectorBatch.count()).toBe(1);

    fetchMock.mockResolvedValueOnce(reply(list, 30, { replay: true }));
    await connector.replenish(p.id, 2, null);
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 2 });
  });

  it('refuses an answer whose duration does not match the prize', async () => {
    const p = await connected();
    fetchMock.mockResolvedValueOnce(reply(codes(1), 7));
    await expect(connector.replenish(p.id, 1, null)).rejects.toMatchObject({
      response: { code: 'SELLZEN_FAILED' },
    });
    expect(await prizes.inventory(p.id)).toMatchObject({ remaining: 0 });
  });

  it('a code used at Sellzen comes back through the signed webhook and the voucher becomes redeemed', async () => {
    const p = await connected();
    const [code] = codes(1);
    fetchMock.mockResolvedValueOnce(reply([code!], 30));
    await connector.replenish(p.id, 1, null);
    await prizes.setTodayLimit(p.id, 10, '00000000-0000-4000-8000-000000000000');
    const user = await prisma.user.create({
      data: {
        publicId: 'sz000001',
        displayName: 'W',
        isTelegramVerified: true,
        lastActiveAt: new Date(),
      },
    });
    const given = await assignment.assign({
      prizeId: p.id,
      userId: user.id,
      idempotencyKey: 'k1',
      source: 'test',
    });
    await assignment.reveal(given.voucherId, user.id);

    const stored = await prisma.prize.findUniqueOrThrow({ where: { id: p.id } });
    const secret = open(stored.webhookSecretEnc!, PEPPER, 'prize-webhook-secret');
    const signature = hmacSha256(secret, code!).toString('hex');
    await request(app.getHttpServer())
      .post(`/api/v1/webhooks/prizes/${p.id}/redeemed`)
      .set('X-Davra-Signature', 'bad')
      .send({ code })
      .expect(401);
    await request(app.getHttpServer())
      .post(`/api/v1/webhooks/prizes/${p.id}/redeemed`)
      .set('X-Davra-Signature', signature)
      .send({ code })
      .expect(200);
    expect(
      (await prisma.voucher.findUniqueOrThrow({ where: { id: given.voucherId } })).status,
    ).toBe('redeemed');
    expect(lifecycle).toBeDefined();
  });

  it('tops up stock automatically only below the minimum, and not again within the hour', async () => {
    const p = await connected({ minStock: 5, batchSize: 4 });
    fetchMock.mockResolvedValueOnce(reply(codes(4), 30));
    expect(await connector.autoReplenish()).toEqual({ ordered: 1 });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).count).toBe(4);
    // Still 4 < 5, but the last order was moments ago.
    expect(await connector.autoReplenish()).toEqual({ ordered: 0 });
    // An hour later the next order may go out; with stock at the minimum nothing is ordered.
    await prisma.prizeInventory.update({
      where: { prizeId: p.id },
      data: { total: 5, remaining: 5 },
    });
    expect(await connector.autoReplenish(new Date(Date.now() + 2 * 3600_000))).toEqual({
      ordered: 0,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('compares used codes with Sellzen: a lost webhook shows as a mismatch, a match as ok', async () => {
    const p = await connected();
    fetchMock.mockResolvedValueOnce(reply(codes(2), 30));
    await connector.replenish(p.id, 2, null);
    const batch = await prisma.connectorBatch.findFirstOrThrow({ where: { prizeId: p.id } });
    expect(batch.voucherBatchId).not.toBeNull();

    const theirs = (redeemed: number) => ({
      ok: true,
      json: async () => ({
        batches: [{ batchId: batch.id, issued: 2, redeemed, converted: 1 }],
      }),
    });
    // Sellzen says one code was used, Davra never heard about it.
    fetchMock.mockResolvedValueOnce(theirs(1));
    expect(await connector.reconcile()).toEqual({ checked: 1, mismatched: 1 });
    expect(
      await prisma.connectorBatch.findUniqueOrThrow({ where: { id: batch.id } }),
    ).toMatchObject({
      reconcileState: 'mismatch',
      partnerRedeemed: 1,
      partnerConverted: 1,
    });
    // Sellzen unreachable: the state stays as it was.
    fetchMock.mockRejectedValueOnce(new Error('down'));
    expect(await connector.reconcile()).toEqual({ checked: 0, mismatched: 0 });
    // Numbers agree again.
    fetchMock.mockResolvedValueOnce(theirs(0));
    await connector.reconcile();
    expect(
      (await prisma.connectorBatch.findUniqueOrThrow({ where: { id: batch.id } })).reconcileState,
    ).toBe('ok');
  });

  it('a prize that is not connected cannot order codes', async () => {
    const p = await prize();
    await expect(connector.replenish(p.id, 1, null)).rejects.toMatchObject({
      response: { code: 'NOT_A_SELLZEN_PRIZE' },
    });
  });
});
