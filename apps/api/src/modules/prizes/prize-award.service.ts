import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrizeFraudService } from './prize-fraud.service';
import { CLAIM_DAYS, type Assigned, VoucherAssignmentService } from './voucher-assignment.service';

/**
 * The winner flow (TZ 6.7): anti-fraud check, stock check and assignment, profile record, bot message.
 * Callers (leagues, challenges, sponsor tasks) pass an idempotency key such as `campaign:user:period`.
 */
@Injectable()
export class PrizeAwardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: VoucherAssignmentService,
    private readonly notifications: NotificationsService,
    private readonly fraud: PrizeFraudService,
  ) {}

  async award(input: {
    prizeId: string;
    userId: string;
    idempotencyKey: string;
    source: string;
  }): Promise<Assigned> {
    // A repeat of an already-made award is answered without new checks (idempotent).
    const prior = await this.prisma.voucher.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: { id: true },
    });
    if (!prior) await this.fraud.enforce(input.userId, input.prizeId);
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
