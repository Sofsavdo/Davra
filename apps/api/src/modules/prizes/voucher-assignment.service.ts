import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Redis } from 'ioredis';
import { type EnvVars } from '../../config/env';
import { Prisma, type Voucher } from '../../generated/prisma/client';
import { buildActivationUrl } from './deep-link';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { open } from '../../common/secret-box';
import { localDayStart } from '../notifications/notification-policy';
import { computeDailyLimit } from './daily-limit';

/** Players who count as "active" for the daily limit: Telegram-verified and seen in the last 24 h. */
// TODO(TZ 6.6): "finished a real game in the last 24 h" — game sessions arrive with M8.1; until then
// recent activity is the stand-in (Q64).
const ACTIVE_WINDOW_MS = 24 * 3600_000;

export interface Assigned {
  voucherId: string;
  prizeId: string;
  expiresAt: Date;
  /** `true` when the same idempotency key had already produced this voucher. */
  repeated: boolean;
}

/**
 * Gives a voucher to a verified user (TZ 6.3, 6.6). One transaction: stock counter, voucher lock
 * (`FOR UPDATE SKIP LOCKED`), voucher update and the journal row either all happen or none does.
 */
/** A winner has this many days to press "claim" before the voucher returns to stock (TZ 6.7). */
export const CLAIM_DAYS = 7;

@Injectable()
export class VoucherAssignmentService {
  private readonly logger = new Logger(VoucherAssignmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async assign(input: {
    prizeId: string;
    userId: string;
    idempotencyKey: string;
    source: string;
  }): Promise<Assigned> {
    const prior = await this.prisma.voucher.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (prior) return this.same(prior, input);

    // Prizes go only to Telegram-verified, active users — never to guests (TZ 6, 13.3.7).
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { isTelegramVerified: true, status: true },
    });
    if (!user?.isTelegramVerified || user.status !== 'active') {
      throw new ForbiddenException({
        code: 'PRIZE_TELEGRAM_REQUIRED',
        message: 'Prizes are given only to Telegram-verified users',
      });
    }
    const prize = await this.prisma.prize.findUnique({
      where: { id: input.prizeId },
      include: { inventory: true },
    });
    if (!prize || !prize.active) {
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });
    }

    const day = localDayStart(new Date());
    const limit = await this.limitFor(prize, day);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Daily limit: counted under a lock on the prize row so parallel winners cannot exceed it.
          await tx.$queryRaw`SELECT id FROM prizes WHERE id = ${prize.id}::uuid FOR UPDATE`;
          const today = await tx.voucher.count({
            where: { prizeId: prize.id, assignedAt: { gte: day } },
          });
          if (today >= limit) {
            throw new ConflictException({
              code: 'DAILY_LIMIT_REACHED',
              message: 'The daily limit for this prize is reached',
            });
          }

          // Stock counter first: the CHECK constraint is the last line of defence.
          const stock = await tx.$executeRaw`
          UPDATE prize_inventory SET remaining = remaining - 1, updated_at = now()
          WHERE prize_id = ${prize.id}::uuid AND remaining > 0`;
          if (stock === 0) {
            throw new ConflictException({ code: 'OUT_OF_STOCK', message: 'No vouchers left' });
          }

          const picked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM vouchers
          WHERE prize_id = ${prize.id}::uuid AND status = 'available'
          ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`;
          const voucherId = picked[0]?.id;
          if (!voucherId) {
            throw new ConflictException({ code: 'OUT_OF_STOCK', message: 'No vouchers left' });
          }

          const now = new Date();
          const expiresAt = new Date(now.getTime() + prize.validityDays * 86_400_000);
          await tx.voucher.update({
            where: { id: voucherId },
            data: {
              status: 'assigned',
              userId: input.userId,
              idempotencyKey: input.idempotencyKey,
              source: input.source,
              assignedAt: now,
              expiresAt,
              claimBy: new Date(now.getTime() + CLAIM_DAYS * 86_400_000),
            },
          });
          await tx.voucherEvent.create({
            data: {
              voucherId,
              fromStatus: 'available',
              toStatus: 'assigned',
              actorType: 'system',
              reason: input.source,
            },
          });
          return { voucherId, prizeId: prize.id, expiresAt, repeated: false };
          // Winners queue on the prize row lock; give them time to wait for a connection.
        },
        { maxWait: 60_000, timeout: 60_000 },
      );
    } catch (error) {
      // Alert outside the transaction: it needs its own connection and must not starve the pool.
      if (
        error instanceof ConflictException &&
        (error.getResponse() as { code?: string }).code === 'OUT_OF_STOCK'
      ) {
        await this.outOfStock(prize.id);
      }
      // Two requests with the same key at once: the loser gets the winner's voucher.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.prisma.voucher.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (winner) return this.same(winner, input);
      }
      throw error;
    }
  }

  /** The code in clear, for its owner only (TZ 6.3: shown only after assignment). */
  async reveal(
    voucherId: string,
    userId: string,
  ): Promise<{ code: string; expiresAt: Date | null; activationUrl: string | null }> {
    const voucher = await this.prisma.voucher.findUnique({
      where: { id: voucherId },
      include: { prize: { select: { deepLinkTemplate: true } } },
    });
    if (
      !voucher ||
      voucher.userId !== userId ||
      !['assigned', 'delivered'].includes(voucher.status)
    ) {
      throw new NotFoundException({ code: 'VOUCHER_NOT_FOUND', message: 'Voucher not found' });
    }
    if (voucher.status === 'assigned' && voucher.claimBy && voucher.claimBy < new Date()) {
      throw new ConflictException({
        code: 'CLAIM_WINDOW_CLOSED',
        message: 'The claim window has closed',
      });
    }
    if (voucher.expiresAt && voucher.expiresAt < new Date()) {
      throw new ConflictException({ code: 'VOUCHER_EXPIRED', message: 'Voucher has expired' });
    }
    const code = open(
      voucher.codeEnc,
      this.config.get('TOKEN_PEPPER', { infer: true }),
      'voucher-code',
      'admin-totp-secret',
    );
    if (voucher.status === 'assigned') {
      await this.prisma.$transaction([
        this.prisma.voucher.updateMany({
          where: { id: voucher.id, status: 'assigned' },
          data: { status: 'delivered' },
        }),
        this.prisma.voucherEvent.create({
          data: {
            voucherId: voucher.id,
            fromStatus: 'assigned',
            toStatus: 'delivered',
            actorType: 'user',
            actorId: userId,
            reason: 'claimed',
          },
        }),
      ]);
    }
    return {
      code,
      expiresAt: voucher.expiresAt,
      activationUrl: buildActivationUrl(voucher.prize.deepLinkTemplate, code),
    };
  }

  private same(voucher: Voucher, input: { prizeId: string; userId: string }): Assigned {
    // A key reused for another user or prize is a client bug, not a repeat.
    if (voucher.userId !== input.userId || voucher.prizeId !== input.prizeId) {
      throw new ConflictException({
        code: 'IDEMPOTENCY_MISMATCH',
        message: 'This key was used for another award',
      });
    }
    return {
      voucherId: voucher.id,
      prizeId: voucher.prizeId,
      expiresAt: voucher.expiresAt ?? new Date(),
      repeated: true,
    };
  }

  /**
   * Today's limit. Auto mode computes it once at the first use of the day and stores it, so the
   * number does not drift during the day; manual mode needs an admin-confirmed row (TZ 6.6).
   */
  private async limitFor(
    prize: {
      id: string;
      limitMode: 'auto' | 'manual';
      kCoef: number;
      dailyMin: number;
      dailyMax: number;
      endsOn: Date | null;
      inventory: { remaining: number } | null;
    },
    day: Date,
  ): Promise<number> {
    const dayDate = new Date(day.getTime() + 5 * 3600_000);
    const key = new Date(dayDate.toISOString().slice(0, 10));
    const stored = await this.prisma.prizeDailyLimit.findUnique({
      where: { prizeId_day: { prizeId: prize.id, day: key } },
    });
    if (stored) return stored.dailyLimit;
    if (prize.limitMode === 'manual') return 0; // waits for the admin to confirm today's number
    const limit = await this.autoLimit(prize);
    await this.prisma.prizeDailyLimit
      .create({ data: { prizeId: prize.id, day: key, dailyLimit: limit, mode: 'auto' } })
      .catch(() => undefined); // another request stored it first: both are the same day's value
    const final = await this.prisma.prizeDailyLimit.findUnique({
      where: { prizeId_day: { prizeId: prize.id, day: key } },
    });
    return final?.dailyLimit ?? limit;
  }

  /** The number the formula gives right now (also shown to the admin before confirming). */
  async autoLimit(prize: {
    kCoef: number;
    dailyMin: number;
    dailyMax: number;
    endsOn: Date | null;
    inventory: { remaining: number } | null;
  }): Promise<number> {
    const active = await this.prisma.user.count({
      where: {
        isTelegramVerified: true,
        status: 'active',
        lastActiveAt: { gte: new Date(Date.now() - ACTIVE_WINDOW_MS) },
      },
    });
    const daysLeft = prize.endsOn
      ? Math.ceil((prize.endsOn.getTime() - Date.now()) / 86_400_000) + 1
      : 30;
    return computeDailyLimit({
      activePlayers: active,
      k: prize.kCoef,
      remaining: prize.inventory?.remaining ?? 0,
      daysLeft,
      min: prize.dailyMin,
      max: prize.dailyMax,
    });
  }

  /** Stock hit zero: new awards are blocked and the sponsor and admin are told once a day (TZ 6.4). */
  private async outOfStock(prizeId: string): Promise<void> {
    const fresh = await this.redis.set(`prize:oos:${prizeId}`, '1', 'EX', 86_400, 'NX');
    if (fresh !== 'OK') return;
    this.logger.warn(`prize ${prizeId} is out of stock`);
    await this.prisma.auditLog
      .create({
        data: {
          kind: 'security',
          action: 'prize.out_of_stock',
          targetType: 'prize',
          targetId: prizeId,
        },
      })
      .catch(() => undefined);
  }
}
