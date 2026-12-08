import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { PrizeFraudService } from './prize-fraud.service';
import { CLAIM_DAYS, type Assigned, VoucherAssignmentService } from './voucher-assignment.service';

/** The winner waits for staff approval (TZ 7.5); no voucher or stock is used until then. */
export interface Pending {
  pending: true;
  reviewId: string;
  reason: 'high_value' | 'new_account';
}

export interface AwardInput {
  prizeId: string;
  userId: string;
  idempotencyKey: string;
  source: string;
  /** A staff member who already looked at this person; skips the high-value review (not the new-account one). */
  approvedBy?: string;
}

/**
 * The winner flow (TZ 6.7): anti-fraud check, optional staff review, stock check and assignment,
 * profile record, bot message. Callers (leagues, challenges, sponsor tasks, recommendations) pass an
 * idempotency key such as `campaign:user:period`.
 */
@Injectable()
export class PrizeAwardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: VoucherAssignmentService,
    private readonly notifications: NotificationsService,
    private readonly fraud: PrizeFraudService,
    private readonly settings: SettingsService,
  ) {}

  async award(input: AwardInput): Promise<Assigned | Pending> {
    // A repeat of an already-made award is answered without new checks (idempotent).
    const prior = await this.prisma.voucher.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: { id: true },
    });
    if (!prior) {
      await this.fraud.enforce(input.userId, input.prizeId);
      const review = await this.gate(input);
      if (review) return review;
    }
    return this.give(input);
  }

  /** Convenience for callers that cannot wait for a review: throws when the award is held. */
  async awardNow(input: AwardInput): Promise<Assigned> {
    const result = await this.award(input);
    if ('pending' in result) {
      throw new ForbiddenException({
        code: 'PRIZE_IN_REVIEW',
        message: 'This prize waits for staff approval',
      });
    }
    return result;
  }

  /** Staff approve a held winner: the voucher is assigned now and the winner is told. */
  async approve(reviewId: string, adminId: string, note?: string): Promise<Assigned> {
    const review = await this.prisma.prizeReview.findUnique({ where: { id: reviewId } });
    if (!review || review.status !== 'pending') {
      throw new ForbiddenException({ code: 'REVIEW_NOT_PENDING', message: 'Nothing to approve' });
    }
    await this.fraud.enforce(review.userId, review.prizeId);
    const given = await this.give({
      prizeId: review.prizeId,
      userId: review.userId,
      idempotencyKey: review.idempotencyKey,
      source: review.source,
    });
    await this.prisma.prizeReview.update({
      where: { id: reviewId },
      data: {
        status: 'approved',
        voucherId: given.voucherId,
        decidedBy: adminId,
        decidedAt: new Date(),
        note: note ?? null,
      },
    });
    return given;
  }

  /** Staff refuse a held winner. The person is not told why (the rules are not for sharing). */
  async reject(reviewId: string, adminId: string, note?: string): Promise<void> {
    const res = await this.prisma.prizeReview.updateMany({
      where: { id: reviewId, status: 'pending' },
      data: { status: 'rejected', decidedBy: adminId, decidedAt: new Date(), note: note ?? null },
    });
    if (res.count === 0) {
      throw new ForbiddenException({ code: 'REVIEW_NOT_PENDING', message: 'Nothing to reject' });
    }
  }

  /** `high_value` or `new_account` when this award must wait for staff, otherwise null. */
  async reasonFor(
    input: Pick<AwardInput, 'prizeId' | 'userId' | 'approvedBy'>,
  ): Promise<'high_value' | 'new_account' | null> {
    const [prize, identity, threshold] = await Promise.all([
      this.prisma.prize.findUnique({
        where: { id: input.prizeId },
        select: { reviewRequired: true },
      }),
      this.prisma.telegramIdentity.findUnique({
        where: { userId: input.userId },
        select: { telegramId: true },
      }),
      this.settings.get('prizes.new_account_tg_id_above'),
    ]);
    if (threshold > 0 && identity && identity.telegramId > BigInt(threshold)) return 'new_account';
    if (prize?.reviewRequired && !input.approvedBy) return 'high_value';
    return null;
  }

  private async gate(input: AwardInput): Promise<Pending | null> {
    const existing = await this.prisma.prizeReview.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing?.status === 'pending') {
      return { pending: true, reviewId: existing.id, reason: existing.reason as Pending['reason'] };
    }
    if (existing?.status === 'rejected') {
      throw new ForbiddenException({
        code: 'PRIZE_NOT_ELIGIBLE',
        message: 'This account cannot receive prizes right now',
      });
    }
    if (existing?.status === 'approved') return null;
    const reason = await this.reasonFor(input);
    if (!reason) return null;
    const created = await this.prisma.prizeReview.create({
      data: {
        prizeId: input.prizeId,
        userId: input.userId,
        idempotencyKey: input.idempotencyKey,
        source: input.source,
        reason,
      },
    });
    return { pending: true, reviewId: created.id, reason };
  }

  private async give(input: AwardInput): Promise<Assigned> {
    const result = await this.assignment.assign(input);
    if (!result.repeated) {
      const prize = await this.prisma.prize.findUnique({
        where: { id: input.prizeId },
        select: { name: true },
      });
      await this.notifications.notify(input.userId, 'prize_won', {
        prizeName: prize?.name ?? '',
        claimDays: CLAIM_DAYS,
        voucherId: result.voucherId,
      });
    }
    return result;
  }
}
