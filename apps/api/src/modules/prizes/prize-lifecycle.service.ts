import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { pepperedHash } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

const BATCH = 200;
const REMIND_BEFORE_DAYS = 3;

/**
 * What happens to a voucher after it is assigned (TZ 6.3, 6.7): unclaimed ones go back to stock,
 * old ones expire, owners get a reminder 3 days before the end, and redemption is recorded.
 */
@Injectable()
export class PrizeLifecycleService {
  private readonly logger = new Logger(PrizeLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  /** One pass of the periodic job; every step is safe to repeat. */
  async tick(now = new Date()): Promise<{ returned: number; expired: number; reminded: number }> {
    const returned = await this.returnUnclaimed(now);
    const expired = await this.expire(now);
    const reminded = await this.remindExpiring(now);
    if (returned + expired + reminded > 0) {
      this.logger.log(`vouchers: returned ${returned}, expired ${expired}, reminded ${reminded}`);
    }
    return { returned, expired, reminded };
  }

  /** Assigned but never claimed in time: the voucher goes back on the shelf (TZ 6.7 step 4). */
  async returnUnclaimed(now: Date): Promise<number> {
    const due = await this.prisma.voucher.findMany({
      where: {
        status: 'assigned',
        claimBy: { lt: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
      take: BATCH,
    });
    let count = 0;
    for (const { id } of due) {
      const done = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string; prize_id: string; user_id: string | null }[]>`
          SELECT id, prize_id, user_id FROM vouchers
          WHERE id = ${id}::uuid AND status = 'assigned' AND claim_by < ${now} FOR UPDATE SKIP LOCKED`;
        const row = rows[0];
        if (!row) return false;
        await tx.voucher.update({
          where: { id },
          data: {
            status: 'available',
            userId: null,
            idempotencyKey: null,
            source: null,
            assignedAt: null,
            expiresAt: null,
            claimBy: null,
            remindedAt: null,
          },
        });
        await tx.$executeRaw`
          UPDATE prize_inventory SET remaining = remaining + 1, updated_at = now()
          WHERE prize_id = ${row.prize_id}::uuid`;
        await tx.voucherEvent.create({
          data: {
            voucherId: id,
            fromStatus: 'assigned',
            toStatus: 'available',
            actorType: 'system',
            reason: 'claim_window_closed',
          },
        });
        return true;
      });
      if (done) count += 1;
    }
    return count;
  }

  /** Past its validity: the code can no longer be used and does not return to stock. */
  async expire(now: Date): Promise<number> {
    const due = await this.prisma.voucher.findMany({
      where: { status: { in: ['assigned', 'delivered'] }, expiresAt: { lt: now } },
      select: { id: true, status: true },
      take: BATCH,
    });
    let count = 0;
    for (const v of due) {
      const moved = await this.prisma.$transaction(async (tx) => {
        const res = await tx.voucher.updateMany({
          where: { id: v.id, status: v.status },
          data: { status: 'expired' },
        });
        if (res.count === 0) return false;
        await tx.voucherEvent.create({
          data: {
            voucherId: v.id,
            fromStatus: v.status,
            toStatus: 'expired',
            actorType: 'system',
            reason: 'validity_ended',
          },
        });
        return true;
      });
      if (moved) count += 1;
    }
    return count;
  }

  /** Reminder 3 days before the end, once per voucher (TZ 6.3). */
  async remindExpiring(now: Date): Promise<number> {
    const horizon = new Date(now.getTime() + REMIND_BEFORE_DAYS * 86_400_000);
    const due = await this.prisma.voucher.findMany({
      where: {
        status: { in: ['assigned', 'delivered'] },
        remindedAt: null,
        userId: { not: null },
        expiresAt: { gt: now, lte: horizon },
      },
      include: { prize: { select: { name: true } } },
      take: BATCH,
    });
    let count = 0;
    for (const v of due) {
      const claimed = await this.prisma.voucher.updateMany({
        where: { id: v.id, remindedAt: null },
        data: { remindedAt: now },
      });
      if (claimed.count === 0 || !v.userId || !v.expiresAt) continue;
      const days = Math.max(1, Math.ceil((v.expiresAt.getTime() - now.getTime()) / 86_400_000));
      await this.notifications.notify(v.userId, 'prize_expiring', {
        prizeName: v.prize.name,
        days,
        voucherId: v.id,
      });
      count += 1;
    }
    return count;
  }

  /** The sponsor (or an admin) reports that the code was used (TZ 6.7 step 5). */
  async redeem(voucherId: string, actor: { type: 'admin' | 'sponsor_webhook'; id?: string }) {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM vouchers WHERE id = ${voucherId}::uuid FOR UPDATE`;
      const current = rows[0]?.status;
      if (!current) {
        throw new NotFoundException({ code: 'VOUCHER_NOT_FOUND', message: 'Voucher not found' });
      }
      if (current === 'redeemed') return { ok: true, repeated: true };
      if (current !== 'delivered') {
        throw new ConflictException({
          code: 'VOUCHER_NOT_REDEEMABLE',
          message: 'Only a claimed voucher can be marked as used',
        });
      }
      await tx.voucher.update({ where: { id: voucherId }, data: { status: 'redeemed' } });
      await tx.voucherEvent.create({
        data: {
          voucherId,
          fromStatus: 'delivered',
          toStatus: 'redeemed',
          actorType: actor.type,
          actorId: actor.id ?? null,
          reason: 'redeemed',
        },
      });
      return { ok: true, repeated: false };
    });
  }

  /** Webhook path: the sponsor identifies the voucher by its code. */
  async redeemByCode(prizeId: string, code: string) {
    const hash = pepperedHash(
      this.config.get('TOKEN_PEPPER', { infer: true }),
      `${prizeId}:${code}`,
    );
    const voucher = await this.prisma.voucher.findUnique({
      where: { prizeId_codeHash: { prizeId, codeHash: hash } },
      select: { id: true },
    });
    if (!voucher) {
      throw new NotFoundException({ code: 'VOUCHER_NOT_FOUND', message: 'Voucher not found' });
    }
    return this.redeem(voucher.id, { type: 'sponsor_webhook' });
  }
}
