import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, type RecTier } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GateService } from '../gate/gate.service';
import { PrizeAwardService } from '../prizes/prize-award.service';
import { PrizeFraudService } from '../prizes/prize-fraud.service';
import { ReferralService } from '../prizes/referral.service';
import { SettingsService } from '../settings/settings.service';
import { closedPeriodKeys, periodKeyOf, periodRange, type RecPeriodType } from './rec-periods';

export const TIERS: RecTier[] = ['vip', 'premium', 'starter'];
/** How many closed periods are snapshotted when nobody has opened the page for a while. */
const LOOKBACK: Record<RecPeriodType, number> = { day: 7, week: 2 };
/** Candidates examined per period: the top by points plus the top by friends brought. */
const CANDIDATES = 300;

export type Reason =
  | 'not_verified'
  | 'not_active'
  | 'restricted'
  | 'previous_winner'
  | 'channels_missing'
  | 'few_invites'
  | 'few_points';

export interface Candidate {
  userId: string;
  publicId: string;
  displayName: string;
  regionCode: string | null;
  xp: number;
  invites: number;
  invitesActive: number;
  games: number;
  channelsPassed: number;
  channelsRequired: number;
  score: number;
  eligible: boolean;
  reasons: Reason[];
}

export interface Config {
  slots: Record<RecPeriodType, Record<RecTier, number>>;
  minInvites: number;
  minXp: number;
  inviteWeight: number;
  prizes: Record<RecTier, string>;
}

type Result = { id: string; ok: true } | { id: string; ok: false; code: string };

/**
 * "Recommended for a prize" lists (Q109). For every closed day and week the points and friends are counted
 * from zero for that period only (the user's lifetime rating is untouched), people who pass every rule are
 * ranked, and the top of the ranking is frozen into three lists: VIP, Premium and Starter. The admin gives
 * the prize by hand. A freed slot is never refilled and a person who has won once never appears again.
 */
@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger(RecommendationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly referrals: ReferralService,
    private readonly fraud: PrizeFraudService,
    private readonly gate: GateService,
    private readonly awards: PrizeAwardService,
  ) {}

  async config(): Promise<Config> {
    const g = <K extends Parameters<SettingsService['get']>[0]>(k: K) => this.settings.get(k);
    const [dv, dp, ds, wv, wp, ws, minInvites, minXp, inviteWeight, pv, pp, ps] = await Promise.all(
      [
        g('rec.day_vip'),
        g('rec.day_premium'),
        g('rec.day_starter'),
        g('rec.week_vip'),
        g('rec.week_premium'),
        g('rec.week_starter'),
        g('rec.min_invites'),
        g('rec.min_xp'),
        g('rec.invite_weight'),
        g('rec.prize_vip'),
        g('rec.prize_premium'),
        g('rec.prize_starter'),
      ],
    );
    return {
      slots: {
        day: { vip: dv, premium: dp, starter: ds },
        week: { vip: wv, premium: wp, starter: ws },
      },
      minInvites,
      minXp,
      inviteWeight,
      prizes: { vip: pv, premium: pp, starter: ps },
    };
  }

  /** Active channel gates: the "mandatory" and sponsor channels a recommended person must belong to. */
  private async requiredGates(now: Date) {
    return this.prisma.campaign.findMany({
      where: {
        format: 'channel_gate',
        status: 'active',
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: { id: true, creative: true },
    });
  }

  /**
   * Everyone who earned points or brought friends in the period, with every rule evaluated. Pure read;
   * the points and friends start at zero at the beginning of the period.
   */
  async standings(
    type: RecPeriodType,
    key: string,
    now = new Date(),
  ): Promise<{ rows: Candidate[]; config: Config }> {
    const { start, end } = periodRange(type, key);
    const config = await this.config();
    const byXp = await this.prisma.$queryRaw<{ user_id: string; xp: bigint }[]>`
      SELECT user_id, SUM(amount) AS xp FROM xp_transactions
      WHERE created_at >= ${start} AND created_at < ${end} AND amount > 0 AND source_type <> 'user_merge'
      GROUP BY user_id ORDER BY xp DESC LIMIT ${CANDIDATES}`;
    const byInvites = await this.prisma.$queryRaw<{ user_id: string }[]>`
      SELECT signup_ref_user_id AS user_id FROM users
      WHERE signup_ref_user_id IS NOT NULL AND created_at >= ${start} AND created_at < ${end}
      GROUP BY signup_ref_user_id ORDER BY COUNT(*) DESC LIMIT ${CANDIDATES}`;
    const ids = [...new Set([...byXp.map((r) => r.user_id), ...byInvites.map((r) => r.user_id)])];
    if (ids.length === 0) return { rows: [], config };

    const [users, xpRows, gates, winners] = await Promise.all([
      this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          publicId: true,
          displayName: true,
          regionCode: true,
          status: true,
          isTelegramVerified: true,
          mergedIntoId: true,
        },
      }),
      this.prisma.$queryRaw<{ user_id: string; xp: bigint }[]>`
        SELECT user_id, SUM(amount) AS xp FROM xp_transactions
        WHERE created_at >= ${start} AND created_at < ${end} AND amount > 0 AND source_type <> 'user_merge'
          AND user_id = ANY(${ids}::uuid[]) GROUP BY user_id`,
      this.requiredGates(now),
      this.prisma.prizeRecommendation.findMany({
        where: { status: 'awarded', userId: { in: ids } },
        select: { userId: true },
      }),
    ]);
    const xpOf = new Map(xpRows.map((r) => [r.user_id, Number(r.xp)]));
    const won = new Set(winners.map((w) => w.userId));
    const gateIds = gates.map((g) => g.id);
    const subs = gateIds.length
      ? await this.prisma.channelSubscription.findMany({
          where: {
            userId: { in: ids },
            campaignId: { in: gateIds },
            state: { in: ['verified', 'join_requested'] },
            // A person who left the channel at a recheck no longer counts as subscribed.
            AND: [
              { OR: [{ stillIn24: null }, { stillIn24: true }] },
              { OR: [{ stillIn7d: null }, { stillIn7d: true }] },
            ],
          },
          select: { userId: true, campaignId: true },
        })
      : [];
    const passedOf = new Map<string, Set<string>>();
    for (const s of subs)
      passedOf.set(s.userId, (passedOf.get(s.userId) ?? new Set()).add(s.campaignId));
    const games = await this.prisma.gameSession.groupBy({
      by: ['userId'],
      where: {
        userId: { in: ids },
        status: 'completed',
        suspicious: false,
        completedAt: { gte: start, lt: end },
      },
      _count: { _all: true },
    });
    const gamesOf = new Map(games.map((g) => [g.userId, g._count._all]));

    const rows: Candidate[] = [];
    for (const u of users) {
      const invites = await this.countInvites(u.id, start, end);
      const xp = xpOf.get(u.id) ?? 0;
      const channelsPassed = passedOf.get(u.id)?.size ?? 0;
      const reasons: Reason[] = [];
      if (!u.isTelegramVerified) reasons.push('not_verified');
      if (u.status !== 'active' || u.mergedIntoId) reasons.push('not_active');
      if (await this.fraud.restricted(u.id, now)) reasons.push('restricted');
      if (won.has(u.id)) reasons.push('previous_winner');
      if (channelsPassed < gateIds.length) reasons.push('channels_missing');
      if (invites.counted < config.minInvites) reasons.push('few_invites');
      if (xp < config.minXp) reasons.push('few_points');
      rows.push({
        userId: u.id,
        publicId: u.publicId,
        displayName: u.displayName,
        regionCode: u.regionCode,
        xp,
        invites: invites.counted,
        invitesActive: invites.active,
        games: gamesOf.get(u.id) ?? 0,
        channelsPassed,
        channelsRequired: gateIds.length,
        score: xp + invites.counted * config.inviteWeight,
        eligible: reasons.length === 0,
        reasons,
      });
    }
    rows.sort(
      (a, b) => Number(b.eligible) - Number(a.eligible) || b.score - a.score || b.xp - a.xp,
    );
    return { rows, config };
  }

  /**
   * Friends who joined in the period and count: Telegram-verified, active, not merged, not restricted and not
   * on a device the inviter uses. `active` is how many of them already satisfy the stricter TZ 7.5 rule.
   */
  private async countInvites(inviterId: string, start: Date, end: Date) {
    const invited = await this.prisma.user.findMany({
      where: {
        signupRefUserId: inviterId,
        id: { not: inviterId },
        createdAt: { gte: start, lt: end },
        isTelegramVerified: true,
        status: 'active',
        mergedIntoId: null,
      },
      select: { id: true },
      take: 500,
    });
    if (invited.length === 0) return { counted: 0, active: 0 };
    const mine = await this.prisma.userDevice.findMany({
      where: { userId: inviterId },
      select: { clientDeviceId: true },
    });
    const myDevices = mine.map((d) => d.clientDeviceId);
    const sameDevice = myDevices.length
      ? await this.prisma.userDevice.findMany({
          where: { userId: { in: invited.map((i) => i.id) }, clientDeviceId: { in: myDevices } },
          select: { userId: true },
        })
      : [];
    const bad = new Set(sameDevice.map((d) => d.userId));
    let counted = 0;
    let active = 0;
    for (const i of invited) {
      if (bad.has(i.id) || (await this.fraud.restricted(i.id))) continue;
      counted += 1;
      if (await this.referrals.isQualified(i.id)) active += 1;
    }
    return { counted, active };
  }

  /** Freezes the list of one finished period. Idempotent: a second call does nothing. */
  async snapshot(type: RecPeriodType, key: string, now = new Date()): Promise<number> {
    const { rows, config } = await this.standings(type, key, now);
    const eligible = rows.filter((r) => r.eligible);
    const data: Prisma.PrizeRecommendationCreateManyInput[] = [];
    let at = 0;
    for (const tier of TIERS) {
      const take = config.slots[type][tier];
      eligible.slice(at, at + take).forEach((r, i) => {
        data.push({
          periodType: type,
          periodKey: key,
          tier,
          userId: r.userId,
          rank: at + i + 1,
          xp: r.xp,
          invites: r.invites,
          invitesActive: r.invitesActive,
          games: r.games,
          channelsPassed: r.channelsPassed,
          channelsRequired: r.channelsRequired,
          score: r.score,
        });
      });
      at += take;
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.prizeRecommendationRun.create({ data: { periodType: type, periodKey: key } });
        await tx.prizeRecommendation.createMany({ data });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return 0;
      throw error;
    }
    return data.length;
  }

  /** Snapshots every recent closed period that has none yet, oldest first (winners drop out of later ones). */
  async ensureSnapshots(now = new Date()): Promise<void> {
    for (const type of ['day', 'week'] as const) {
      const keys = closedPeriodKeys(type, now, LOOKBACK[type]);
      const done = await this.prisma.prizeRecommendationRun.findMany({
        where: { periodType: type, periodKey: { in: keys } },
        select: { periodKey: true },
      });
      const have = new Set(done.map((d) => d.periodKey));
      for (const key of keys) {
        if (have.has(key)) continue;
        try {
          await this.snapshot(type, key, now);
        } catch (error) {
          this.logger.error(`recommendation snapshot ${type} ${key} failed: ${String(error)}`);
        }
      }
    }
  }

  /** Waiting recommendations of one kind of period, newest period first. */
  async pending(type: RecPeriodType) {
    const rows = await this.prisma.prizeRecommendation.findMany({
      where: { periodType: type, status: 'pending' },
      orderBy: [{ periodKey: 'desc' }, { rank: 'asc' }],
      include: { user: { select: { publicId: true, displayName: true, regionCode: true } } },
      take: 500,
    });
    return rows.map((r) => ({
      id: r.id,
      periodKey: r.periodKey,
      tier: r.tier,
      rank: r.rank,
      xp: r.xp,
      invites: r.invites,
      invitesActive: r.invitesActive,
      games: r.games,
      channelsPassed: r.channelsPassed,
      channelsRequired: r.channelsRequired,
      score: r.score,
      user: r.user,
    }));
  }

  async awarded() {
    const rows = await this.prisma.prizeRecommendation.findMany({
      where: { status: 'awarded' },
      orderBy: { decidedAt: 'desc' },
      include: { user: { select: { publicId: true, displayName: true, regionCode: true } } },
      take: 500,
    });
    const prizes = await this.prisma.prize.findMany({
      where: { id: { in: rows.flatMap((r) => (r.prizeId ? [r.prizeId] : [])) } },
      select: { id: true, name: true },
    });
    const name = new Map(prizes.map((p) => [p.id, p.name]));
    return rows.map((r) => ({
      id: r.id,
      periodType: r.periodType,
      periodKey: r.periodKey,
      tier: r.tier,
      xp: r.xp,
      invites: r.invites,
      prizeName: r.prizeId ? (name.get(r.prizeId) ?? '') : '',
      decidedAt: r.decidedAt,
      user: r.user,
    }));
  }

  /**
   * The admin approves one or several people (one by one or as a group). Each is checked again right now:
   * not a winner yet, still in every required channel, anti-fraud. A failure on one does not stop the rest.
   */
  async award(ids: string[], adminId: string): Promise<Result[]> {
    const config = await this.config();
    const results: Result[] = [];
    for (const id of ids) results.push(await this.awardOne(id, adminId, config));
    return results;
  }

  private async awardOne(id: string, adminId: string, config: Config): Promise<Result> {
    const rec = await this.prisma.prizeRecommendation.findUnique({
      where: { id },
      include: { user: { select: { telegramIdentity: { select: { telegramId: true } } } } },
    });
    if (!rec) return { id, ok: false, code: 'NOT_FOUND' };
    if (rec.status !== 'pending') return { id, ok: false, code: 'NOT_PENDING' };
    const already = await this.prisma.prizeRecommendation.findFirst({
      where: { userId: rec.userId, status: 'awarded' },
      select: { id: true },
    });
    if (already) {
      await this.withdrawOthers(rec.userId, null);
      return { id, ok: false, code: 'ALREADY_WINNER' };
    }
    const prizeId = config.prizes[rec.tier];
    if (!prizeId) return { id, ok: false, code: 'PRIZE_NOT_SET' };
    const telegramId = rec.user.telegramIdentity?.telegramId;
    if (!telegramId) return { id, ok: false, code: 'NOT_VERIFIED' };
    // Left a required channel since the list was made: not given (a failed check lets the person through, Q54).
    for (const gate of await this.requiredGates(new Date())) {
      const channel = (gate.creative as { channel?: string } | null)?.channel;
      if (channel && (await this.gate.membership(channel, telegramId)) === 'not_member') {
        return { id, ok: false, code: 'LEFT_CHANNEL' };
      }
    }
    let voucherId: string;
    try {
      const given = await this.awards.award({
        prizeId,
        userId: rec.userId,
        idempotencyKey: `rec:${rec.userId}`,
        source: 'recommendation',
        approvedBy: adminId,
      });
      // Held for staff review (new Telegram account): the person stays on the list until it is approved.
      if ('pending' in given) return { id, ok: false, code: 'IN_REVIEW' };
      voucherId = given.voucherId;
    } catch (error) {
      const code = (error as { response?: { code?: string } }).response?.code;
      return { id, ok: false, code: code ?? 'AWARD_FAILED' };
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.prizeRecommendation.update({
          where: { id },
          data: {
            status: 'awarded',
            prizeId,
            voucherId,
            decidedBy: adminId,
            decidedAt: new Date(),
          },
        });
        await this.withdrawOthers(rec.userId, id, tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return { id, ok: false, code: 'ALREADY_WINNER' };
      }
      throw error;
    }
    return { id, ok: true };
  }

  /** The winner leaves every other list; the freed slots stay empty. */
  private async withdrawOthers(
    userId: string,
    exceptId: string | null,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    await tx.prizeRecommendation.updateMany({
      where: { userId, status: 'pending', ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { status: 'withdrawn', note: 'won elsewhere' },
    });
  }

  async dismiss(id: string, adminId: string, reason: string) {
    const rec = await this.prisma.prizeRecommendation.findUnique({ where: { id } });
    if (!rec) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    if (rec.status !== 'pending') {
      throw new ConflictException({ code: 'NOT_PENDING', message: 'Already decided' });
    }
    await this.prisma.prizeRecommendation.update({
      where: { id },
      data: { status: 'dismissed', decidedBy: adminId, decidedAt: new Date(), note: reason },
    });
  }

  /** A prize chosen for a tier must exist (and be active), otherwise the admin gets a clear error at once. */
  async assertPrizes(ids: string[]): Promise<void> {
    for (const id of ids) {
      const prize = await this.prisma.prize.findUnique({ where: { id }, select: { active: true } });
      if (!prize?.active) {
        throw new NotFoundException({
          code: 'PRIZE_NOT_FOUND',
          message: 'Prize not found or inactive',
        });
      }
    }
  }

  currentKey(type: RecPeriodType, now = new Date()): string {
    return periodKeyOf(type, now);
  }
}
