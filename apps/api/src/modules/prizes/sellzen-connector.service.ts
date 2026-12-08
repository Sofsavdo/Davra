import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomToken } from '../../common/crypto';
import { open, seal } from '../../common/secret-box';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { PrizesService } from './prizes.service';

export const TIERS = ['starter', 'premium', 'vip'] as const;
export type SellzenTier = (typeof TIERS)[number];
/** How long Sellzen accepts a code before it is given out; must outlive the time a code waits in stock. */
export const SELLZEN_CODE_TTL_DAYS = 90;
const MAX_BATCH = 500;
/** An automatic order is not repeated for the same prize within this time, even after a failure. */
const AUTO_COOLDOWN_MS = 60 * 60_000;
const REQUEST_TIMEOUT_MS = 15_000;

interface SellzenBatch {
  batchId: string;
  prize: string;
  days: number;
  codes: string[];
  replay: boolean;
}

/**
 * Sellzen issues and recognises the codes itself (owner decision 2026-12-08): Davra orders a batch with the
 * partner key, imports it through the normal voucher import, and Sellzen reports a used code back to the
 * signed webhook. Sellzen's own daily cap and per-code single use protect its cost.
 */
@Injectable()
export class SellzenConnectorService {
  private readonly logger = new Logger(SellzenConnectorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly prizes: PrizesService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  private get pepper(): string {
    return this.config.get('TOKEN_PEPPER', { infer: true });
  }

  private settings() {
    const url = this.config.get('SELLZEN_API_URL', { infer: true });
    const key = this.config.get('SELLZEN_PARTNER_KEY', { infer: true });
    if (!url || !key) {
      throw new ServiceUnavailableException({
        code: 'CONNECTOR_OFF',
        message: 'Sellzen connection is not configured',
      });
    }
    return { url: url.replace(/\/+$/, ''), key };
  }

  private callbackUrl(prizeId: string): string {
    const base =
      this.config.get('API_PUBLIC_URL', { infer: true }) ||
      `${this.config.get('WEB_BASE_URL', { infer: true }).replace(/\/+$/, '')}/api/v1`;
    return `${base.replace(/\/+$/, '')}/webhooks/prizes/${prizeId}/redeemed`;
  }

  /** Turns a prize into a Sellzen prize: tier, stock rules, activation link and a webhook secret. */
  async configure(
    prizeId: string,
    input: { tier: SellzenTier; minStock: number; batchSize: number },
  ) {
    const prize = await this.prisma.prize.findUnique({ where: { id: prizeId } });
    if (!prize)
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });
    const { url } = this.settings();
    const data: Record<string, unknown> = {
      connector: 'sellzen',
      connectorTier: input.tier,
      connectorMinStock: input.minStock,
      connectorBatchSize: Math.min(input.batchSize, MAX_BATCH),
      deepLinkTemplate: `${url}/?promo={code}&utm_source=davra&utm_campaign=${input.tier}#/pricing`,
    };
    // The secret is created here, never shown: only Sellzen (told per batch) and this server know it.
    if (!prize.webhookSecretEnc) {
      data.webhookSecretEnc = seal(randomToken(32), this.pepper, 'prize-webhook-secret');
    }
    await this.prisma.prize.update({ where: { id: prizeId }, data });
  }

  async status(prizeId: string) {
    const [prize, batches] = await Promise.all([
      this.prisma.prize.findUnique({
        where: { id: prizeId },
        select: {
          connector: true,
          connectorTier: true,
          connectorMinStock: true,
          connectorBatchSize: true,
          validityDays: true,
        },
      }),
      this.prisma.connectorBatch.findMany({
        where: { prizeId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);
    if (!prize)
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });
    return { ...prize, enabled: this.isConfigured(), batches };
  }

  isConfigured(): boolean {
    return (
      !!this.config.get('SELLZEN_API_URL', { infer: true }) &&
      !!this.config.get('SELLZEN_PARTNER_KEY', { infer: true })
    );
  }

  /**
   * Orders `count` codes and imports them. A batch that failed earlier is retried first with the same id,
   * so Sellzen answers with the same codes instead of issuing new ones.
   */
  async replenish(prizeId: string, count: number, actorId: string | null) {
    if (!Number.isInteger(count) || count < 1 || count > MAX_BATCH) {
      throw new BadRequestException({ code: 'BAD_COUNT', message: `1–${MAX_BATCH}` });
    }
    const prize = await this.prisma.prize.findUnique({ where: { id: prizeId } });
    if (!prize)
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });
    if (prize.connector !== 'sellzen' || !prize.connectorTier || !prize.webhookSecretEnc) {
      throw new ConflictException({
        code: 'NOT_A_SELLZEN_PRIZE',
        message: 'Not connected to Sellzen',
      });
    }
    const { url, key } = this.settings();
    const pending = await this.prisma.connectorBatch.findFirst({
      where: { prizeId, status: { in: ['requested', 'failed'] } },
      orderBy: { createdAt: 'asc' },
    });
    if (pending?.status === 'requested' && Date.now() - pending.updatedAt.getTime() < 60_000) {
      throw new ConflictException({
        code: 'BATCH_IN_PROGRESS',
        message: 'An order is already running',
      });
    }
    const batch =
      pending ??
      (await this.prisma.connectorBatch.create({
        data: { prizeId, requested: count, createdBy: actorId },
      }));
    const asked = pending?.requested ?? count;

    let reply: SellzenBatch;
    try {
      const res = await fetch(`${url}/api/partner/davra/codes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-partner-key': key },
        body: JSON.stringify({
          batchId: batch.id,
          prize: prize.connectorTier,
          count: asked,
          days: prize.validityDays,
          claimDays: SELLZEN_CODE_TTL_DAYS,
          callbackUrl: this.callbackUrl(prizeId),
          webhookSecret: open(
            prize.webhookSecretEnc,
            this.pepper,
            'prize-webhook-secret',
            'admin-totp-secret',
          ),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const body = (await res.json().catch(() => ({}))) as Partial<SellzenBatch> & {
        error?: string;
      };
      if (!res.ok) throw new Error(`Sellzen ${res.status}: ${body.error ?? 'error'}`);
      if (
        !Array.isArray(body.codes) ||
        body.codes.length === 0 ||
        body.days !== prize.validityDays
      ) {
        throw new Error('Sellzen sent an unexpected answer');
      }
      reply = body as SellzenBatch;
    } catch (error) {
      await this.fail(batch.id, error);
      throw new BadGatewayException({
        code: 'SELLZEN_FAILED',
        message: 'Sellzen did not give the codes; try again',
      });
    }

    try {
      const result = await this.prizes.importCsv(
        prizeId,
        `sellzen:${batch.id.slice(0, 8)}`,
        ['code', ...reply.codes].join('\n'),
        actorId,
      );
      const voucherBatch = await this.prisma.voucherBatch.findFirst({
        where: { prizeId, filename: `sellzen:${batch.id.slice(0, 8)}` },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      await this.prisma.connectorBatch.update({
        where: { id: batch.id },
        data: {
          status: 'imported',
          imported: result.imported,
          error: null,
          voucherBatchId: voucherBatch?.id ?? null,
        },
      });
      return { ...result, connectorBatchId: batch.id, replay: reply.replay };
    } catch (error) {
      await this.fail(batch.id, error);
      throw error;
    }
  }

  private async fail(id: string, error: unknown) {
    const message = String((error as Error).message ?? error).slice(0, 200);
    this.logger.warn(`sellzen batch ${id} failed: ${message}`);
    await this.prisma.connectorBatch.update({
      where: { id },
      data: { status: 'failed', error: message },
    });
  }

  /**
   * Compares every imported order with what Sellzen reports (issued, used, paid afterwards). A difference
   * in the used count means a redeem webhook was lost or never sent: `mismatch` feeds the alerts centre.
   * Sellzen being unreachable changes nothing (the previous state stays).
   */
  async reconcile(now = new Date()): Promise<{ checked: number; mismatched: number }> {
    if (!this.isConfigured()) return { checked: 0, mismatched: 0 };
    const { url, key } = this.settings();
    const batches = await this.prisma.connectorBatch.findMany({
      where: { status: 'imported', voucherBatchId: { not: null } },
      select: { id: true, voucherBatchId: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    if (batches.length === 0) return { checked: 0, mismatched: 0 };
    let theirs: Map<string, { issued: number; redeemed: number; converted: number }>;
    try {
      const res = await fetch(`${url}/api/partner/davra/reconcile`, {
        headers: { 'x-partner-key': key },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Sellzen ${res.status}`);
      const body = (await res.json()) as {
        batches?: { batchId: string; issued: number; redeemed: number; converted: number }[];
      };
      theirs = new Map((body.batches ?? []).map((b) => [b.batchId, b]));
    } catch (error) {
      this.logger.warn(`sellzen reconcile failed: ${String(error)}`);
      return { checked: 0, mismatched: 0 };
    }
    let checked = 0;
    let mismatched = 0;
    for (const b of batches) {
      const t = theirs.get(b.id);
      if (!t) continue;
      const ours = await this.prisma.voucher.count({
        where: { batchId: b.voucherBatchId!, status: 'redeemed' },
      });
      const state = ours === t.redeemed ? 'ok' : 'mismatch';
      checked += 1;
      if (state === 'mismatch') mismatched += 1;
      await this.prisma.connectorBatch.update({
        where: { id: b.id },
        data: {
          reconcileState: state,
          reconciledAt: now,
          partnerIssued: t.issued,
          partnerRedeemed: t.redeemed,
          partnerConverted: t.converted,
        },
      });
    }
    return { checked, mismatched };
  }

  /** Worker job: orders a new batch for every Sellzen prize that runs low. Never throws for one prize. */
  async autoReplenish(now = new Date()): Promise<{ ordered: number }> {
    if (!this.isConfigured()) return { ordered: 0 };
    const prizes = await this.prisma.prize.findMany({
      where: { connector: 'sellzen', active: true, connectorMinStock: { gt: 0 } },
      include: { inventory: { select: { remaining: true } } },
    });
    let ordered = 0;
    for (const p of prizes) {
      if ((p.inventory?.remaining ?? 0) >= p.connectorMinStock) continue;
      const recent = await this.prisma.connectorBatch.findFirst({
        where: { prizeId: p.id, createdAt: { gt: new Date(now.getTime() - AUTO_COOLDOWN_MS) } },
        select: { id: true },
      });
      if (recent) continue;
      try {
        await this.replenish(p.id, p.connectorBatchSize, null);
        ordered += 1;
      } catch (error) {
        this.logger.warn(`auto replenish of ${p.id} failed: ${String(error)}`);
      }
    }
    return { ordered };
  }
}
