import { ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import { GrammyError } from 'grammy';
import { Redis } from 'ioredis';
import { type SubscriptionState } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { BotService } from '../bot/bot.service';
import { CampaignsService } from '../sponsors/campaigns.service';

/** At most two channels at a time (TZ 5.1). */
export const MAX_GATE_CHANNELS = 2;
/** `getChatMember` result cache (TZ 5.1). */
export const CHECK_CACHE_SEC = 30 * 60;
export const MIN_ABANDONMENT_SAMPLE = 50;
export const ABANDONMENT_THRESHOLD = 0.2;

export type MemberCheck = 'member' | 'not_member' | 'unknown';

export interface GateChannel {
  campaignId: string;
  channel: string;
  passed: boolean;
}

const MEMBER_STATUSES = new Set(['creator', 'administrator', 'member']);

/**
 * Channel gate (TZ 5.1): shown only to Telegram users, only before they create their own content, never
 * before playing or reading a friend's content. Any technical failure lets the person through.
 */
@Injectable()
export class GateService {
  private readonly logger = new Logger(GateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly campaigns: CampaignsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Active gate campaigns, at most two, soonest-started first. */
  private async activeGates(now = new Date()) {
    const rows = await this.prisma.campaign.findMany({
      where: {
        format: 'channel_gate',
        status: 'active',
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      orderBy: { startsAt: 'asc' },
      take: MAX_GATE_CHANNELS,
      select: { id: true, creative: true },
    });
    return rows.flatMap((row) => {
      const channel = (row.creative as { channel?: string } | null)?.channel;
      return channel ? [{ id: row.id, channel }] : [];
    });
  }

  /** What the Mini App must show before "create". Never throws: a failure means "no gate". */
  async status(userId: string): Promise<{ required: boolean; channels: GateChannel[] }> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { isTelegramVerified: true },
      });
      if (!user?.isTelegramVerified) return { required: false, channels: [] };
      const gates = await this.activeGates();
      if (gates.length === 0) return { required: false, channels: [] };
      const passed = await this.prisma.channelSubscription.findMany({
        where: { userId, campaignId: { in: gates.map((g) => g.id) } },
        select: { campaignId: true },
      });
      const done = new Set(passed.map((p) => p.campaignId));
      const channels = gates.map((g) => ({
        campaignId: g.id,
        channel: g.channel,
        passed: done.has(g.id),
      }));
      return { required: channels.some((c) => !c.passed), channels };
    } catch (error) {
      this.logger.warn(`gate status failed, letting the user through: ${String(error)}`);
      return { required: false, channels: [] };
    }
  }

  /** Server-side enforcement before an own quiz is created; only for the Mini App surface. */
  async assertPassed(userId: string, surface: string | undefined): Promise<void> {
    if (surface !== 'miniapp') return;
    const state = await this.status(userId);
    if (state.required) {
      throw new ForbiddenException({
        code: 'GATE_REQUIRED',
        message: 'Subscribe to the sponsor channel first',
        details: { channels: state.channels.filter((c) => !c.passed).map((c) => c.channel) },
      });
    }
  }

  /** One `getChatMember` call, cached for 30 minutes; Telegram errors map to `unknown`. */
  async membership(channel: string, telegramId: bigint, cacheKey?: string): Promise<MemberCheck> {
    if (cacheKey) {
      const cached = await this.redis.get(cacheKey);
      if (cached === 'member' || cached === 'not_member') return cached;
    }
    let result: MemberCheck;
    try {
      const member = await this.bots.bot.api.getChatMember(channel, Number(telegramId));
      result =
        MEMBER_STATUSES.has(member.status) ||
        (member.status === 'restricted' && 'is_member' in member && member.is_member)
          ? 'member'
          : 'not_member';
    } catch (error) {
      // "user not found" is an answer; everything else (network, 429, bot not admin) is our problem.
      const description = error instanceof GrammyError ? error.description : String(error);
      this.logger.warn(`getChatMember(${channel}) failed: ${description}`);
      return /user not found|participant_id_invalid/i.test(description) ? 'not_member' : 'unknown';
    }
    if (cacheKey && result === 'member')
      await this.redis.set(cacheKey, result, 'EX', CHECK_CACHE_SEC);
    return result;
  }

  /** The "Check" button. Returns whether this channel is now passed. */
  async check(
    userId: string,
    campaignId: string,
  ): Promise<{ passed: boolean; state?: SubscriptionState }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { telegramIdentity: { select: { telegramId: true } } },
    });
    const telegramId = user?.telegramIdentity?.telegramId;
    const gate = (await this.activeGates()).find((g) => g.id === campaignId);
    // Not a Telegram user or the gate is gone: nothing to enforce.
    if (!telegramId || !gate) return { passed: true };

    const existing = await this.prisma.channelSubscription.findUnique({
      where: { campaignId_userId: { campaignId, userId } },
    });
    if (existing) return { passed: true, state: existing.state };

    const verdict = await this.membership(
      gate.channel,
      telegramId,
      `gate:chk:${campaignId}:${userId}`,
    );
    let state: SubscriptionState | null = null;
    if (verdict === 'member') state = 'verified';
    else if (verdict === 'unknown') state = 'skipped';
    else if (await this.redis.get(`gate:join:${gate.channel}:${telegramId}`))
      state = 'join_requested';
    if (!state) return { passed: false };

    await this.prisma.channelSubscription.upsert({
      where: { campaignId_userId: { campaignId, userId } },
      create: { campaignId, userId, channel: gate.channel, state },
      update: {},
    });
    if (state === 'verified') await this.finishWhenFull(campaignId);
    return { passed: true, state };
  }

  /** A closed channel: Telegram tells the bot about the join request, which counts as passed (TZ 5.1). */
  async recordJoinRequest(channelUsername: string, telegramId: number): Promise<void> {
    const channel = `@${channelUsername}`.toLowerCase();
    await this.redis.set(`gate:join:${channel}:${telegramId}`, '1', 'EX', 7 * 86_400);
  }

  /** The order limit is reached: the gate switches itself off (TZ 5.1). */
  private async finishWhenFull(campaignId: string): Promise<void> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { quantity: true, status: true },
    });
    if (!campaign || campaign.status !== 'active') return;
    const verified = await this.prisma.channelSubscription.count({
      where: { campaignId, state: { in: ['verified', 'join_requested'] } },
    });
    if (verified >= campaign.quantity) {
      await this.campaigns
        .transition(campaignId, 'finish', { type: 'system' }, { note: 'subscriber limit reached' })
        .catch(() => undefined);
    }
  }

  /** Called when a person creates own content: they did not abandon after the gate. */
  async markCreated(userId: string): Promise<void> {
    await this.prisma.channelSubscription.updateMany({
      where: { userId, createdContentAt: null },
      data: { createdContentAt: new Date() },
    });
  }

  /** The sponsor report (TZ 5.1): who passed and who stayed after 24 h and 7 days. */
  async report(campaignId: string) {
    const [total, byState, still24, left24, still7, left7, created] = await Promise.all([
      this.prisma.channelSubscription.count({ where: { campaignId } }),
      this.prisma.channelSubscription.groupBy({
        by: ['state'],
        where: { campaignId },
        _count: { _all: true },
      }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn24: true } }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn24: false } }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn7d: true } }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn7d: false } }),
      this.prisma.channelSubscription.count({
        where: { campaignId, createdContentAt: { not: null } },
      }),
    ]);
    const states = Object.fromEntries(byState.map((r) => [r.state, r._count._all]));
    return {
      passed: total,
      verified: states.verified ?? 0,
      joinRequested: states.join_requested ?? 0,
      skipped: states.skipped ?? 0,
      after24h: { stayed: still24, left: left24 },
      after7d: { stayed: still7, left: left7 },
      /** Billable: still subscribed after 7 days (shown as "net subscribers"). */
      netSubscribers: still7,
      createdContent: created,
    };
  }
}
