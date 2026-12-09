import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { PrismaService } from '../../prisma/prisma.service';

const TOP = 20;

export interface IqRatingView {
  /** Best counted score per person, highest first (public names only). */
  top: { rank: number; name: string; iq: number }[];
  /** The viewer's best counted score and place, or null before one. */
  me: { rank: number; iq: number } | null;
  /** How many people have a counted score. */
  players: number;
}

/** The IQ rating: each person's best counted result; flagged (rushed, too few answers) plays are out. */
@ApiTags('iq')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('iq')
export class IqController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('rating')
  async rating(@CurrentUser() user: AuthUser): Promise<IqRatingView> {
    const rows = await this.prisma.$queryRaw<{ user_id: string; name: string; best: number }[]>`
      SELECT gs.user_id, u.display_name AS name, MAX(gs.score)::int AS best
      FROM game_sessions gs JOIN users u ON u.id = gs.user_id
      WHERE gs.game = 'iq' AND gs.status = 'completed' AND NOT gs.suspicious
        AND gs.score IS NOT NULL AND u.status = 'active'
      GROUP BY gs.user_id, u.display_name
      ORDER BY best DESC, MIN(gs.completed_at) ASC`;
    const mineAt = rows.findIndex((r) => r.user_id === user.id);
    const mine = mineAt >= 0 ? rows[mineAt]! : null;
    // Equal scores share a place: 1 + everybody strictly ahead.
    const rank = mine ? 1 + rows.filter((r) => r.best > mine.best).length : 0;
    return {
      top: rows.slice(0, TOP).map((r, i) => ({ rank: i + 1, name: r.name, iq: r.best })),
      me: mine ? { rank, iq: mine.best } : null,
      players: rows.length,
    };
  }
}
