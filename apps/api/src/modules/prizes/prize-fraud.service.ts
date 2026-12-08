import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const deny = (code: string, message: string) => new ForbiddenException({ code, message });

/** Prize anti-fraud (TZ 7.5): shared devices and IPs, restrictions, per-sponsor cap. */
@Injectable()
export class PrizeFraudService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Throws `PRIZE_NOT_ELIGIBLE` / `PRIZE_SPONSOR_LIMIT`; marks a device or IP cluster as suspicious. */
  async check(userId: string, prizeId: string, now = new Date()): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mergedIntoId: true },
    });
    if (user?.mergedIntoId || (await this.restricted(userId, now))) {
      throw deny('PRIZE_NOT_ELIGIBLE', 'This account cannot receive prizes right now');
    }

    const cluster = await this.sharedCluster(userId);
    if (cluster) {
      await this.prisma.userRestriction.create({
        data: { userId, kind: 'suspicious', reason: `many accounts on one ${cluster}` },
      });
      throw deny('PRIZE_NOT_ELIGIBLE', 'This account cannot receive prizes right now');
    }

    const prize = await this.prisma.prize.findUnique({
      where: { id: prizeId },
      select: { sponsorId: true },
    });
    if (prize) {
      const days = await this.settings.get('prizes.sponsor_period_days');
      const cap = await this.settings.get('prizes.sponsor_period_cap');
      const taken = await this.prisma.voucher.count({
        where: {
          userId,
          prize: { sponsorId: prize.sponsorId },
          status: { in: ['assigned', 'delivered', 'redeemed', 'expired'] },
          assignedAt: { gte: new Date(now.getTime() - days * 86_400_000) },
        },
      });
      if (taken >= cap) {
        throw deny('PRIZE_SPONSOR_LIMIT', 'The prize limit for this sponsor is reached');
      }
    }
  }

  async restricted(userId: string, now = new Date()): Promise<boolean> {
    const found = await this.prisma.userRestriction.findFirst({
      where: {
        userId,
        liftedAt: null,
        kind: { in: ['prizes', 'suspicious'] },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { id: true },
    });
    return found !== null;
  }

  /** `device` or `ip` when too many live accounts share one of this user's devices or IP hashes. */
  private async sharedCluster(userId: string): Promise<'device' | 'ip' | null> {
    const mine = await this.prisma.userDevice.findMany({
      where: { userId },
      select: { clientDeviceId: true, ipHash: true },
    });
    const maxDevice = await this.settings.get('prizes.max_accounts_per_device');
    const maxIp = await this.settings.get('prizes.max_accounts_per_ip');
    for (const d of mine) {
      const accounts = await this.prisma.userDevice.findMany({
        where: { clientDeviceId: d.clientDeviceId, user: { mergedIntoId: null } },
        distinct: ['userId'],
        select: { userId: true },
      });
      if (accounts.length > maxDevice) return 'device';
    }
    const ips = [...new Set(mine.map((d) => d.ipHash).filter((v): v is string => !!v))];
    for (const ipHash of ips) {
      const accounts = await this.prisma.userDevice.findMany({
        where: { ipHash, user: { mergedIntoId: null } },
        distinct: ['userId'],
        select: { userId: true },
      });
      if (accounts.length > maxIp) return 'ip';
    }
    return null;
  }
}
