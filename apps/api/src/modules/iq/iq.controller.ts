import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { PrismaService } from '../../prisma/prisma.service';

const TOP = 20;

class RatingQuery {
  @IsOptional() @IsIn(['all', 'friends']) scope?: 'all' | 'friends';
}

export interface IqRatingView {
  /** Best counted score per person, highest first (public names only). */
  top: { rank: number; name: string; iq: number }[];
  /** The viewer's best counted score and place, or null before one. */
  me: { rank: number; iq: number } | null;
  /** How many people have a counted score (in the chosen scope). */
  players: number;
  scope: 'all' | 'friends';
}

/** The IQ rating: each person's best counted result; flagged (rushed, too few answers) plays are out. */
@ApiTags('iq')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('iq')
export class IqController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('rating')
  async rating(@CurrentUser() user: AuthUser, @Query() q: RatingQuery): Promise<IqRatingView> {
    const scope = q.scope ?? 'all';
    const friends = scope === 'friends' ? await this.friendIds(user.id) : null;
    const all = await this.prisma.$queryRaw<{ user_id: string; name: string; best: number }[]>`
      SELECT gs.user_id, u.display_name AS name, MAX(gs.score)::int AS best
      FROM game_sessions gs JOIN users u ON u.id = gs.user_id
      WHERE gs.game = 'iq' AND gs.status = 'completed' AND NOT gs.suspicious
        AND gs.score IS NOT NULL AND u.status = 'active'
      GROUP BY gs.user_id, u.display_name
      ORDER BY best DESC, MIN(gs.completed_at) ASC`;
    const rows = friends ? all.filter((r) => friends.has(r.user_id)) : all;
    const mineAt = rows.findIndex((r) => r.user_id === user.id);
    const mine = mineAt >= 0 ? rows[mineAt]! : null;
    // Equal scores share a place: 1 + everybody strictly ahead.
    const rank = mine ? 1 + rows.filter((r) => r.best > mine.best).length : 0;
    return {
      top: rows.slice(0, TOP).map((r, i) => ({ rank: i + 1, name: r.name, iq: r.best })),
      me: mine ? { rank, iq: mine.best } : null,
      players: rows.length,
      scope,
    };
  }

  /**
   * "Friends" are the people the viewer is tied to by a link: whoever invited them, whoever they
   * invited, and anyone they played a duel against. The viewer is always in their own list.
   */
  private async friendIds(userId: string): Promise<Set<string>> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM users WHERE signup_ref_user_id = ${userId}::uuid
      UNION SELECT signup_ref_user_id FROM users
        WHERE id = ${userId}::uuid AND signup_ref_user_id IS NOT NULL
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
