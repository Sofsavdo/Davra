import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

const deny = (code: string, message: string) => new ForbiddenException({ code, message });

export type Verdict =
  | { ok: true }
  | { ok: false; code: 'PRIZE_NOT_ELIGIBLE' | 'PRIZE_SPONSOR_LIMIT'; suspicious?: string };

/** Prize anti-fraud (TZ 7.5): shared devices and IPs, restrictions, per-sponsor cap. */
@Injectable()
export class PrizeFraudService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Throws when the user may not get this prize; a detected device/IP cluster is recorded once. */
  async enforce(userId: string, prizeId: string, now = new Date()): Promise<void> {
    const verdict = await this.assess(userId, prizeId, now);
    if (verdict.ok) return;
    if (verdict.suspicious) await this.markSuspicious(userId, verdict.suspicious);
    throw deny(
      verdict.code,
      verdict.code === 'PRIZE_SPONSOR_LIMIT'
        ? 'The prize limit for this sponsor is reached'
        : 'This account cannot receive prizes right now',
    );
  }

  /** Read-only decision, so it can be reused (reports, admin views) without side effects. */
  async assess(userId: string, prizeId: string, now = new Date()): Promise<Verdict> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mergedIntoId: true },
    });
    if (user?.mergedIntoId || (await this.restricted(userId, now))) {
      return { ok: false, code: 'PRIZE_NOT_ELIGIBLE' };
    }
    const cluster = await this.sharedCluster(userId);
    if (cluster) {
      return {
        ok: false,
        code: 'PRIZE_NOT_ELIGIBLE',
        suspicious: `many accounts on one ${cluster}`,
      };
    }

    const prize = await this.prisma.prize.findUnique({
      where: { id: prizeId },
      select: { sponsorId: true },
    });
    if (prize) {
      const [days, cap] = await Promise.all([
        this.settings.get('prizes.sponsor_period_days'),
        this.settings.get('prizes.sponsor_period_cap'),
      ]);
      const taken = await this.prisma.voucher.count({
        where: {
          userId,
          prize: { sponsorId: prize.sponsorId },
          status: { in: ['assigned', 'delivered', 'redeemed', 'expired'] },
          assignedAt: { gte: new Date(now.getTime() - days * 86_400_000) },
        },
      });
      if (taken >= cap) return { ok: false, code: 'PRIZE_SPONSOR_LIMIT' };
    }
    return { ok: true };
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

  private async markSuspicious(userId: string, reason: string): Promise<void> {
    if (await this.restricted(userId)) return;
    await this.prisma.userRestriction.create({ data: { userId, kind: 'suspicious', reason } });
  }

  /**
   * `device` or `ip` when too many live accounts share one of this user's devices or IP hashes:
   * one grouped query per kind, however many devices the user has.
   */
  private async sharedCluster(userId: string): Promise<'device' | 'ip' | null> {
    const mine = await this.prisma.userDevice.findMany({
      where: { userId },
      select: { clientDeviceId: true, ipHash: true },
    });
    if (mine.length === 0) return null;
    const [maxDevice, maxIp] = await Promise.all([
      this.settings.get('prizes.max_accounts_per_device'),
      this.settings.get('prizes.max_accounts_per_ip'),
    ]);
    const devices = [...new Set(mine.map((d) => d.clientDeviceId))];
    const overDevice = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(DISTINCT d.user_id) AS n
      FROM user_devices d JOIN users u ON u.id = d.user_id AND u.merged_into_id IS NULL
      WHERE d.client_device_id = ANY(${devices}::text[])
      GROUP BY d.client_device_id HAVING COUNT(DISTINCT d.user_id) > ${maxDevice} LIMIT 1`;
    if (overDevice.length > 0) return 'device';
    const ips = [...new Set(mine.map((d) => d.ipHash).filter((v): v is string => !!v))];
    if (ips.length === 0) return null;
    const overIp = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(DISTINCT d.user_id) AS n
      FROM user_devices d JOIN users u ON u.id = d.user_id AND u.merged_into_id IS NULL
      WHERE d.ip_hash = ANY(${ips}::text[])
      GROUP BY d.ip_hash HAVING COUNT(DISTINCT d.user_id) > ${maxIp} LIMIT 1`;
    return overIp.length > 0 ? 'ip' : null;
  }
}
