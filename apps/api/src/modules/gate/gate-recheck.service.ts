import { AlertsService } from '../alerts/alerts.service';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { ABANDONMENT_THRESHOLD, GateService, MIN_ABANDONMENT_SAMPLE } from './gate.service';

const BATCH = 200;
const H24 = 24 * 3600_000;
const D7 = 7 * 86_400_000;

/**
 * Background re-checks (TZ 5.1): 24 hours and 7 days after passing, plus the abandonment alert.
 * Telegram allows ~30 requests/s, so a run handles a bounded batch and the next run continues.
 */
@Injectable()
export class GateRecheckService {
  private readonly logger = new Logger(GateRecheckService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gate: GateService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly alertsCentre: AlertsService,
  ) {}

  async run(now = new Date()): Promise<{ rechecked: number; alerts: number }> {
    let rechecked = 0;
    for (const stage of ['24h', '7d'] as const) {
      const age = stage === '24h' ? H24 : D7;
      const due = await this.prisma.channelSubscription.findMany({
        where: {
          state: { in: ['verified', 'join_requested'] },
          passedAt: { lte: new Date(now.getTime() - age) },
          ...(stage === '24h' ? { recheck24At: null } : { recheck7dAt: null }),
        },
        include: { user: { select: { telegramIdentity: { select: { telegramId: true } } } } },
        orderBy: { passedAt: 'asc' },
        take: BATCH,
      });
      for (const row of due) {
        const telegramId = row.user.telegramIdentity?.telegramId;
        if (!telegramId) continue;
        const verdict = await this.gate.membership(row.channel, telegramId);
        // A failed check is retried next run instead of being counted as a departure.
        if (verdict === 'unknown') continue;
        const stillIn = verdict === 'member';
        await this.prisma.channelSubscription.update({
          where: { id: row.id },
          data:
            stage === '24h'
              ? { recheck24At: now, stillIn24: stillIn }
              : { recheck7dAt: now, stillIn7d: stillIn },
        });
        rechecked++;
      }
    }
    return { rechecked, alerts: await this.abandonmentAlerts(now) };
  }

  /** More than 20% of those who passed the gate never created anything: tell the admins (TZ 5.1). */
  async abandonmentAlerts(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - H24);
    const campaigns = await this.prisma.campaign.findMany({
      where: { format: 'channel_gate', status: 'active' },
      select: { id: true, name: true },
    });
    let alerts = 0;
    for (const campaign of campaigns) {
      const [sample, abandoned] = await Promise.all([
        this.prisma.channelSubscription.count({
          where: { campaignId: campaign.id, state: 'verified', passedAt: { lte: cutoff } },
        }),
        this.prisma.channelSubscription.count({
          where: {
            campaignId: campaign.id,
            state: 'verified',
            passedAt: { lte: cutoff },
            createdContentAt: null,
          },
        }),
      ]);
      if (sample < MIN_ABANDONMENT_SAMPLE || abandoned / sample <= ABANDONMENT_THRESHOLD) continue;
      const key = `gate:alert:${campaign.id}:${now.toISOString().slice(0, 10)}`;
      if ((await this.redis.set(key, '1', 'EX', 2 * 86_400, 'NX')) !== 'OK') continue;
      await this.prisma.auditLog.create({
        data: {
          kind: 'security',
          action: 'gate.abandonment_high',
          targetType: 'campaign',
          targetId: campaign.id,
          after: { name: campaign.name, sample, abandoned, share: abandoned / sample },
        },
      });
      await this.alertsCentre.raise({
        kind: 'gateAbandonment',
        key: `gate:${campaign.id}:${now.toISOString().slice(0, 10)}`,
        severity: 'warn',
        params: { campaign: campaign.name, sample, abandoned },
        section: 'analytics',
      });
      this.logger.warn(`gate ${campaign.id}: ${abandoned}/${sample} abandoned after the gate`);
      alerts++;
    }
    return alerts;
  }
}
