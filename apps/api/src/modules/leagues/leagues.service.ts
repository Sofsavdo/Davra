import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Redis } from 'ioredis';
import { Prisma } from '../../generated/prisma/client';
import { REDIS } from '../../redis/redis.module';
import { PrismaService } from '../../prisma/prisma.service';
import { dayKey } from '../daily/daily-rules';
import { GameEngineService } from '../game-engine/game-engine.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UserMergeService } from '../users/user-merge.service';
import {
  daysLeft,
  GROUP_SIZE,
  isPromoted,
  MAX_TIER,
  nextTier,
  promotionSlots,
  rank,
  weekEndOf,
  weekStartOf,
} from './league-rules';

type Tx = Prisma.TransactionClient;
type Row = { user_id: string; name: string; joined_at: Date; xp: number };

export interface LeagueView {
  week: string;
  /** Whole days until the week closes (Monday 00:00 Tashkent). */
  daysLeft: number;
  tier: number;
  maxTier: number;
  joined: boolean;
  groupSize: number;
  promotionSlots: number;
  me: { rank: number; xp: number; zone: 'promotion' | 'safe' } | null;
  /** Public display names only. */
  standings: { rank: number; name: string; xp: number; isMe: boolean }[];
  /** How the previous week ended for this person, if they played in it. */
  last: { week: string; tier: number; rank: number; promoted: boolean } | null;
}

const tashkentStart = (day: string) => new Date(`${day}T00:00:00+05:00`);
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const asDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Weekly leagues (TZ 2.3): a person joins a group of 30 in their tier on the first XP of the week,
 * the week's XP decides the order, and the top 5 move up when the week closes.
 */
@Injectable()
export class LeaguesService implements OnModuleInit {
  private readonly logger = new Logger(LeaguesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
    private readonly notifications: NotificationsService,
    private readonly merges: UserMergeService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit(): void {
    this.engine.onCompleted((sessionId, userId) => this.onPlay(sessionId, userId));
    this.merges.register({
      name: 'leagues',
      merge: (tx, from, to) => this.mergeUsers(tx, from, to),
    });
  }

  private async onPlay(sessionId: string, userId: string): Promise<void> {
    const earned = await this.prisma.xpTransaction.findUnique({
      where: { idempotencyKey: `game:${sessionId}` },
    });
    if (!earned || earned.amount <= 0) return;
    await this.ensureMember(userId, weekStartOf(dayKey(earned.createdAt)));
  }

  /**
   * The week's seat number in a tier, from one Redis counter: seat n sits in group ⌈n / 30⌉.
   * Every new player of the week joins here, so it must not lock or scan (the database path below
   * counted all of the tier's members under one lock and made all first games of the week queue).
   * If the counter was lost mid-week it restarts from the members already placed.
   */
  private async nextSeat(week: string, tier: number): Promise<number> {
    const key = `league:seats:${week}:${tier}`;
    const seat = await this.redis.incr(key);
    if (seat !== 1) return seat;
    await this.redis.expire(key, 14 * 86_400);
    const placed = await this.prisma.leagueMember.count({ where: { week: toDate(week), tier } });
    return placed > 0 ? this.redis.incrby(key, placed) : seat;
  }

  /** Puts the person into a group with room in their tier; one place per week. */
  async ensureMember(userId: string, week: string): Promise<void> {
    const existing = await this.prisma.leagueMember.findUnique({
      where: { week_userId: { week: toDate(week), userId } },
    });
    if (existing) return;
    const tier = (await this.prisma.userLeague.findUnique({ where: { userId } }))?.tier ?? 1;
    const seat = await this.nextSeat(week, tier).catch((e: Error) => {
      this.logger.warn(`league seat counter unavailable, using the database: ${e.message}`);
      return null;
    });
    if (seat !== null) {
      try {
        await this.prisma.leagueMember.create({
          data: { week: toDate(week), tier, groupNo: Math.ceil(seat / GROUP_SIZE), userId },
        });
      } catch (error) {
        // Already placed by a concurrent request: the seat stays empty, nothing else changes.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
          throw error;
        }
      }
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      // One writer per week and tier, so two people cannot overfill the same group.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`league:${week}:${tier}`}))`;
      const again = await tx.leagueMember.findUnique({
        where: { week_userId: { week: toDate(week), userId } },
      });
      if (again) return;
      const open = await tx.$queryRaw<{ group_no: number }[]>`
        SELECT group_no FROM league_members
        WHERE week = ${week}::date AND tier = ${tier}
        GROUP BY group_no HAVING count(*) < ${GROUP_SIZE}
        ORDER BY group_no LIMIT 1`;
      let groupNo = open[0]?.group_no;
      if (groupNo === undefined) {
        const max = await tx.$queryRaw<{ n: number | null }[]>`
          SELECT max(group_no)::int AS n FROM league_members WHERE week = ${week}::date AND tier = ${tier}`;
        groupNo = (max[0]?.n ?? 0) + 1;
      }
      await tx.leagueMember.create({
        data: { week: toDate(week), tier, groupNo, userId },
      });
    });
  }

  /**
   * XP earned inside the week by the members of one group (merges and removals are not "earned"; task XP
   * is for joining a channel, not for skill, so the league leaves it out).
   */
  private standings(tx: Tx | PrismaService, week: string, tier: number, groupNo: number) {
    return tx.$queryRaw<Row[]>`
      SELECT m.user_id, u.display_name AS name, m.joined_at,
             COALESCE(SUM(x.amount) FILTER (WHERE x.amount > 0 AND x.reason <> 'user_merge'
               AND x.source_type <> 'sponsor_task'), 0)::int AS xp
      FROM league_members m
      JOIN users u ON u.id = m.user_id
      LEFT JOIN xp_transactions x ON x.user_id = m.user_id
        AND x.created_at >= ${tashkentStart(week)} AND x.created_at < ${tashkentStart(weekEndOf(week))}
      WHERE m.week = ${week}::date AND m.tier = ${tier} AND m.group_no = ${groupNo}
      GROUP BY m.user_id, u.display_name, m.joined_at`;
  }

  async view(userId: string, now = new Date()): Promise<LeagueView> {
    await this.closeFinishedWeeks(now).catch((e: Error) =>
      this.logger.warn(`closing weeks failed: ${e.message}`),
    );
    const today = dayKey(now);
    const week = weekStartOf(today);
    const [member, league, lastResult] = await Promise.all([
      this.prisma.leagueMember.findUnique({
        where: { week_userId: { week: toDate(week), userId } },
      }),
      this.prisma.userLeague.findUnique({ where: { userId } }),
      this.prisma.leagueResult.findFirst({
        where: { userId, week: { lt: toDate(week) } },
        orderBy: { week: 'desc' },
      }),
    ]);
    const last = lastResult
      ? {
          week: asDay(lastResult.week),
          tier: lastResult.tier,
          rank: lastResult.rank,
          promoted: lastResult.promoted,
        }
      : null;
    const base = {
      week,
      daysLeft: daysLeft(week, today),
      maxTier: MAX_TIER,
      last,
    };
    if (!member) {
      return {
        ...base,
        tier: league?.tier ?? 1,
        joined: false,
        groupSize: 0,
        promotionSlots: 0,
        me: null,
        standings: [],
      };
    }
    const ranked = rank(
      (await this.standings(this.prisma, week, member.tier, member.groupNo)).map((r) => ({
        userId: r.user_id,
        name: r.name,
        xp: r.xp,
        joinedAt: r.joined_at,
      })),
    );
    const slots = promotionSlots(ranked.length);
    const mine = ranked.find((r) => r.userId === userId);
    return {
      ...base,
      tier: member.tier,
      joined: true,
      groupSize: ranked.length,
      promotionSlots: slots,
      me: mine
        ? {
            rank: mine.rank,
            xp: mine.xp,
            zone: isPromoted(mine.rank, Math.max(mine.xp, 1), ranked.length) ? 'promotion' : 'safe',
          }
        : null,
      standings: ranked.map((r) => ({
        rank: r.rank,
        name: r.name,
        xp: r.xp,
        isMe: r.userId === userId,
      })),
    };
  }

  /** Closes every finished week that still has open groups; cheap when there is nothing to do. */
  async closeFinishedWeeks(now = new Date()): Promise<number> {
    const current = weekStartOf(dayKey(now));
    const weeks = await this.prisma.$queryRaw<{ week: Date }[]>`
      SELECT DISTINCT m.week FROM league_members m
      WHERE m.week < ${current}::date
        AND NOT EXISTS (SELECT 1 FROM league_results r WHERE r.week = m.week AND r.user_id = m.user_id)
      ORDER BY m.week`;
    for (const w of weeks) await this.closeWeek(asDay(w.week));
    return weeks.length;
  }

  /** Ranks every open group of the week, records the result once and moves the winners up a tier. */
  async closeWeek(week: string): Promise<void> {
    const promoted: { userId: string; tier: number }[] = [];
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`league-close:${week}`}))`;
      const groups = await tx.$queryRaw<{ tier: number; group_no: number }[]>`
        SELECT DISTINCT m.tier, m.group_no FROM league_members m
        WHERE m.week = ${week}::date
          AND NOT EXISTS (SELECT 1 FROM league_results r WHERE r.week = m.week AND r.user_id = m.user_id)`;
      for (const g of groups) {
        const ranked = rank(
          (await this.standings(tx, week, g.tier, g.group_no)).map((r) => ({
            userId: r.user_id,
            xp: r.xp,
            joinedAt: r.joined_at,
          })),
        );
        for (const r of ranked) {
          const up = isPromoted(r.rank, r.xp, ranked.length);
          await tx.leagueResult.createMany({
            data: [
              {
                week: toDate(week),
                tier: g.tier,
                groupNo: g.group_no,
                userId: r.userId,
                rank: r.rank,
                xp: r.xp,
                promoted: up,
              },
            ],
            skipDuplicates: true,
          });
          const tier = nextTier(g.tier, up);
          await tx.userLeague.upsert({
            where: { userId: r.userId },
            create: { userId: r.userId, tier },
            update: { tier },
          });
          if (up && tier > g.tier) promoted.push({ userId: r.userId, tier });
        }
      }
    });
    for (const p of promoted) {
      await this.notifications.notify(p.userId, 'league_promoted', { tier: p.tier });
    }
  }

  /** Guest -> Telegram merge (TZ 3.1): the higher tier survives; one place per week, the target's wins. */
  private async mergeUsers(tx: Tx, from: string, to: string): Promise<Record<string, number>> {
    const [a, b] = await Promise.all([
      tx.userLeague.findUnique({ where: { userId: from } }),
      tx.userLeague.findUnique({ where: { userId: to } }),
    ]);
    if (a && a.tier > (b?.tier ?? 0)) {
      await tx.userLeague.upsert({
        where: { userId: to },
        create: { userId: to, tier: a.tier },
        update: { tier: a.tier },
      });
    }
    await tx.userLeague.deleteMany({ where: { userId: from } });
    const members = await tx.$executeRaw`
      UPDATE league_members SET user_id = ${to}::uuid
      WHERE user_id = ${from}::uuid
        AND week NOT IN (SELECT week FROM league_members WHERE user_id = ${to}::uuid)`;
    await tx.leagueMember.deleteMany({ where: { userId: from } });
    await tx.$executeRaw`
      UPDATE league_results SET user_id = ${to}::uuid
      WHERE user_id = ${from}::uuid
        AND week NOT IN (SELECT week FROM league_results WHERE user_id = ${to}::uuid)`;
    await tx.leagueResult.deleteMany({ where: { userId: from } });
    return { membershipsMoved: members };
  }
}
