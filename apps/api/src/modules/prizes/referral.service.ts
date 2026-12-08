import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { localDayKey } from '../notifications/notification-policy';
import { PrizeFraudService } from './prize-fraud.service';

/**
 * Referral qualification (TZ 7.5): an invite counts only when the invited person is Telegram-verified,
 * not suspicious, and has played on enough different days.
 */
@Injectable()
export class ReferralService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly fraud: PrizeFraudService,
  ) {}

  async isQualified(invitedUserId: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: invitedUserId },
      select: { isTelegramVerified: true, status: true, mergedIntoId: true },
    });
    if (!user?.isTelegramVerified || user.status !== 'active' || user.mergedIntoId) return false;
    if (await this.fraud.restricted(invitedUserId)) return false;
    // TODO(TZ 7.5): completed plays of every game; until M8.1 only quiz answers are plays.
    const answers = await this.prisma.quizAnswer.findMany({
      where: { userId: invitedUserId },
      select: { createdAt: true },
    });
    const days = new Set(answers.map((a) => localDayKey(a.createdAt)));
    return days.size >= (await this.settings.get('referral.min_active_days'));
  }

  /** Invited people of this user whose invite counts. */
  async qualifiedCount(inviterId: string): Promise<number> {
    const invited = await this.prisma.user.findMany({
      where: { signupRefUserId: inviterId, id: { not: inviterId } },
      select: { id: true },
      take: 1000,
    });
    let count = 0;
    for (const u of invited) if (await this.isQualified(u.id)) count += 1;
    return count;
  }
}
