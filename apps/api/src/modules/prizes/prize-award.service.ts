import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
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
  ) {}

  async award(input: {
    prizeId: string;
    userId: string;
    idempotencyKey: string;
    source: string;
  }): Promise<Assigned> {
    await this.fraudCheck(input.userId);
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

  /**
   * First line of defence: a user with a live restriction, or a merged (duplicate) profile, gets no
   * prize. Device, IP and account-age rules arrive with the referral checks (M7.8).
   */
  private async fraudCheck(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mergedIntoId: true },
    });
    const restriction = await this.prisma.userRestriction.findFirst({
      where: {
        userId,
        liftedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      select: { id: true },
    });
    if (user?.mergedIntoId || restriction) {
      throw new ForbiddenException({
        code: 'PRIZE_NOT_ELIGIBLE',
        message: 'This account cannot receive prizes right now',
      });
    }
  }
}
