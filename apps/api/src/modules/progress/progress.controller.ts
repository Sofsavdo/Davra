import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { PrismaService } from '../../prisma/prisma.service';
import { rankFor } from '../game-engine/ranks';
import { XpService } from '../game-engine/xp.service';
import { LeaguesService } from '../leagues/leagues.service';
import { StreaksService } from '../streaks/streaks.service';

const SCOPES = ['all', 'region', 'friends'] as const;
const TOP = 20;

class RankingQuery {
  @IsOptional()
  @IsIn(SCOPES)
  scope?: (typeof SCOPES)[number];
}

export interface XpRankingView {
  scope: (typeof SCOPES)[number];
  top: { rank: number; name: string; xp: number; isMe: boolean }[];
  me: { rank: number; xp: number } | null;
  players: number;
  /** Region scope only: the person has not picked a region yet. */
  needRegion?: boolean;
}

/**
 * The profile hub's data (TZ 2.3): XP is the one main number, the rank is its named band, the streak
 * and the weekly league sit beside it, and one ranking answers "where am I" for everybody, my region
 * and my friends.
 */
@ApiTags('progress')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('progress')
export class ProgressController {
  constructor(
    private readonly xp: XpService,
    private readonly streaks: StreaksService,
    private readonly leagues: LeaguesService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const [xp, streak, league, friends, profile] = await Promise.all([
      this.xp.summary(user.id),
      this.streaks.view(user.id),
      this.leagues.view(user.id),
      this.friendIds(user.id),
      this.prisma.user.findUnique({
        where: { id: user.id },
        select: { regionCode: true },
      }),
    ]);
    return {
      xp: { ...xp, rank: rankFor(xp.xpTotal) },
      streak,
      league,
      // Friends = everybody tied to me by a link, a solved test or a duel (the viewer excluded).
      invited: friends.size - 1,
      regionCode: profile?.regionCode ?? null,
    };
  }

  /** XP ranking: everybody, people of my region, or the people I am tied to by a link or a duel. */
  @Get('ranking')
  async ranking(@CurrentUser() user: AuthUser, @Query() q: RankingQuery): Promise<XpRankingView> {
    const scope = q.scope ?? 'all';
    const me = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { regionCode: true },
    });
    if (scope === 'region' && !me?.regionCode) {
      return { scope, top: [], me: null, players: 0, needRegion: true };
    }
    const friends = scope === 'friends' ? await this.friendIds(user.id) : null;
    const rows = await this.prisma.$queryRaw<{ user_id: string; name: string; xp: number }[]>`
      SELECT l.user_id, u.display_name AS name, l.xp_total AS xp
      FROM user_levels l JOIN users u ON u.id = l.user_id
      WHERE u.status = 'active' AND l.xp_total > 0
        AND (${scope !== 'region'} OR u.region_code = ${me?.regionCode ?? ''})
      ORDER BY l.xp_total DESC, l.updated_at ASC
      LIMIT 5000`;
    const list = friends ? rows.filter((r) => friends.has(r.user_id)) : rows;
    const mine = list.find((r) => r.user_id === user.id) ?? null;
    return {
      scope,
      top: list.slice(0, TOP).map((r, i) => ({
        rank: i + 1,
        name: r.name,
        xp: r.xp,
        isMe: r.user_id === user.id,
      })),
      // Equal XP shares a place: 1 + everybody strictly ahead.
      me: mine ? { rank: 1 + list.filter((r) => r.xp > mine.xp).length, xp: mine.xp } : null,
      players: list.length,
    };
  }

  /**
   * People the viewer is tied to: who invited them, whom they invited, people who solved their
   * BIZ tests, and duel opponents. The viewer is always in the set.
   */
  private async friendIds(userId: string): Promise<Set<string>> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE signup_ref_user_id = ${userId}::uuid
      UNION SELECT signup_ref_user_id FROM users
        WHERE id = ${userId}::uuid AND signup_ref_user_id IS NOT NULL
      UNION SELECT a.user_id FROM quiz_answers a
        JOIN quizzes q ON q.id = a.quiz_id
        WHERE q.author_id = ${userId}::uuid AND a.user_id <> ${userId}::uuid
      UNION SELECT q.author_id FROM quiz_answers a
        JOIN quizzes q ON q.id = a.quiz_id
        WHERE a.user_id = ${userId}::uuid AND q.author_id <> ${userId}::uuid
      UNION SELECT other.user_id FROM duel_plays mine
        JOIN duel_plays other ON other.duel_id = mine.duel_id AND other.user_id <> mine.user_id
        WHERE mine.user_id = ${userId}::uuid
      UNION SELECT d.creator_id FROM duel_plays mine
        JOIN duels d ON d.id = mine.duel_id AND d.creator_id <> mine.user_id
        WHERE mine.user_id = ${userId}::uuid
      UNION SELECT ${userId}::uuid`;
    return new Set(rows.map((r) => r.id));
  }
}
