import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { dayKey } from '../daily/daily-rules';
import { GameEngineService } from '../game-engine/game-engine.service';
import { SettingsService } from '../settings/settings.service';
import { capRemaining, rankRegions, seasonEnd, seasonOf, type RegionTotal } from './region-rules';

export interface RegionsView {
  season: string;
  endsOn: string;
  board: { rank: number; region: string; points: number; players: number }[];
  /** The viewer's own region and its place, if they chose one. */
  mine: { region: string; rank: number } | null;
  /** Winner of the last closed season. */
  lastWinner: { season: string; region: string; points: number } | null;
}

const KEY_TTL_SEC = 45 * 86_400;
const boardKey = (season: string) => `regions:board:${season}`;
const playersKey = (season: string, region: string) => `regions:players:${season}:${region}`;

/**
 * The regions contest (TZ 2.1, 2.3): finished plays and created quizzes add points to the player's
 * own region. The Postgres journal is the truth; Redis sorted sets serve the live ranking and are
 * rebuilt from the journal whenever they are missing.
 */
@Injectable()
export class RegionsService implements OnModuleInit {
  private readonly logger = new Logger(RegionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
    private readonly settings: SettingsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit(): void {
    this.engine.onCompleted((sessionId, userId) => this.onPlay(sessionId, userId));
  }

  /** A play earns its region the XP it earned the player, so a flagged play earns nothing. */
  private async onPlay(sessionId: string, userId: string): Promise<void> {
    const xp = await this.prisma.xpTransaction.findUnique({
      where: { idempotencyKey: `game:${sessionId}` },
    });
    if (!xp || xp.amount <= 0) return;
    await this.award(userId, xp.amount, 'game_session', sessionId);
  }

  /** Adds points to the person's region; a repeat of the same source changes nothing. */
  async award(
    userId: string,
    points: number,
    sourceType: string,
    sourceId: string,
    now = new Date(),
  ): Promise<number> {
    if (points <= 0) return 0;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { regionCode: true },
    });
    if (!user?.regionCode) return 0;

    const today = dayKey(now);
    const season = seasonOf(today);
    const cap = await this.settings.get('regions.user_daily_cap');
    const dayStart = new Date(`${today}T00:00:00+05:00`);
    const used = await this.prisma.regionPoint.aggregate({
      where: { userId, createdAt: { gte: dayStart } },
      _sum: { points: true },
    });
    const grant = Math.min(points, capRemaining(cap, used._sum.points ?? 0));
    if (grant <= 0) return 0;

    const inserted = await this.prisma.$executeRaw`
      INSERT INTO region_points (id, season, region, user_id, points, source_type, source_id, idempotency_key, created_at)
      VALUES (gen_random_uuid(), ${season}, ${user.regionCode}, ${userId}::uuid, ${grant},
              ${sourceType}, ${sourceId}, ${`${sourceType}:${sourceId}`}, ${now})
      ON CONFLICT (idempotency_key) DO NOTHING`;
    if (inserted === 0) return 0;
    await this.bump(season, user.regionCode, userId, grant);
    return grant;
  }

  /** Live update of the sorted set; skipped when the set is absent (it is rebuilt on the next read). */
  private async bump(season: string, region: string, userId: string, points: number) {
    try {
      if (await this.redis.exists(boardKey(season))) {
        await this.redis.zincrby(boardKey(season), points, region);
        await this.redis.pfadd(playersKey(season, region), userId);
      }
    } catch (error) {
      this.logger.warn(`redis update skipped: ${(error as Error).message}`);
    }
  }

  private async totalsFromJournal(season: string): Promise<RegionTotal[]> {
    const rows = await this.prisma.$queryRaw<{ region: string; points: number; players: number }[]>`
      SELECT region, SUM(points)::int AS points, count(DISTINCT user_id)::int AS players
      FROM region_points WHERE season = ${season} GROUP BY region`;
    return rows;
  }

  private async rebuild(season: string, totals: RegionTotal[]): Promise<void> {
    const key = boardKey(season);
    const tx = this.redis.multi().del(key);
    for (const t of totals) tx.zadd(key, t.points, t.region);
    if (totals.length === 0) tx.zadd(key, 0, 'TK').zrem(key, 'TK');
    const players = await this.prisma.$queryRaw<{ region: string; user_id: string }[]>`
      SELECT DISTINCT region, user_id FROM region_points WHERE season = ${season}`;
    for (const t of totals) tx.del(playersKey(season, t.region));
    for (const p of players) tx.pfadd(playersKey(season, p.region), p.user_id);
    tx.expire(key, KEY_TTL_SEC);
    await tx.exec();
  }

  private async totals(season: string): Promise<RegionTotal[]> {
    try {
      const key = boardKey(season);
      if (!(await this.redis.exists(key))) {
        await this.rebuild(season, await this.totalsFromJournal(season));
      }
      const scores = await this.redis.zrange(key, 0, -1, 'WITHSCORES');
      const out: RegionTotal[] = [];
      for (let i = 0; i < scores.length; i += 2) {
        const region = scores[i]!;
        out.push({
          region,
          points: Number(scores[i + 1]),
          players: await this.redis.pfcount(playersKey(season, region)),
        });
      }
      return out;
    } catch (error) {
      this.logger.warn(`redis unavailable, reading the journal: ${(error as Error).message}`);
      return this.totalsFromJournal(season);
    }
  }

  async view(userId: string | undefined, now = new Date()): Promise<RegionsView> {
    await this.closeFinishedSeasons(now).catch((e: Error) =>
      this.logger.warn(`closing seasons failed: ${e.message}`),
    );
    const season = seasonOf(dayKey(now));
    const board = rankRegions(await this.totals(season));
    const user = userId
      ? await this.prisma.user.findUnique({ where: { id: userId }, select: { regionCode: true } })
      : null;
    const mine = user?.regionCode
      ? { region: user.regionCode, rank: board.find((b) => b.region === user.regionCode)!.rank }
      : null;
    const last = await this.prisma.regionSeasonResult.findFirst({
      where: { rank: 1 },
      orderBy: { season: 'desc' },
    });
    return {
      season,
      endsOn: seasonEnd(season),
      board,
      mine,
      lastWinner: last ? { season: last.season, region: last.region, points: last.points } : null,
    };
  }

  /** Writes the final ranking of every finished season once (the winner is announced from it). */
  async closeFinishedSeasons(now = new Date()): Promise<number> {
    const current = seasonOf(dayKey(now));
    const open = await this.prisma.$queryRaw<{ season: string }[]>`
      SELECT DISTINCT p.season FROM region_points p
      WHERE p.season < ${current}
        AND NOT EXISTS (SELECT 1 FROM region_season_results r WHERE r.season = p.season)
      ORDER BY p.season`;
    for (const { season } of open) {
      const ranked = rankRegions(await this.totalsFromJournal(season));
      await this.prisma.regionSeasonResult.createMany({
        data: ranked.map((r) => ({
          season,
          region: r.region,
          rank: r.rank,
          points: r.points,
          players: r.players,
        })),
        skipDuplicates: true,
      });
    }
    return open.length;
  }
}
