import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { parseSkin, pickActive, type SeasonSkin } from './season-rules';

export interface SeasonView {
  code: string;
  names: Record<string, string>;
  skin: SeasonSkin | null;
  heroGame: string | null;
  startsAt: string;
  endsAt: string;
}

export interface Recap {
  season: { code: string; names: Record<string, string>; startsAt: string; endsAt: string };
  /** Friends who answered my quizzes in the season. */
  friendsAnswered: number;
  /** The friend who knew me best (public display name), if anybody answered. */
  bestFriend: string | null;
  lettersReceived: number;
  plays: number;
  xp: number;
}

type Row = {
  id: string;
  code: string;
  names: unknown;
  skin: unknown;
  heroGame: string | null;
  startsAt: Date;
  endsAt: Date;
};

/** The seasonal calendar (TZ 2.3): seasons switch on by date, one hero mechanic, a skin, a recap. */
@Injectable()
export class SeasonsService {
  constructor(private readonly prisma: PrismaService) {}

  private view(row: Row): SeasonView {
    return {
      code: row.code,
      names: row.names as Record<string, string>,
      skin: parseSkin(row.skin),
      heroGame: row.heroGame,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
    };
  }

  /** The season running now, or null (the app then shows the everyday home). */
  async current(now = new Date()): Promise<SeasonView | null> {
    const rows = await this.prisma.season.findMany({
      where: { enabled: true, startsAt: { lte: now }, endsAt: { gt: now } },
    });
    const row = pickActive(rows, now);
    return row ? this.view(row) : null;
  }

  /** Running and upcoming seasons, soonest first. */
  async calendar(now = new Date()): Promise<SeasonView[]> {
    const rows = await this.prisma.season.findMany({
      where: { enabled: true, endsAt: { gt: now } },
      orderBy: { startsAt: 'asc' },
      take: 12,
    });
    return rows.map((r) => this.view(r));
  }

  /** "How your season went" (TZ 2.3): read from the journals, never typed in by the client. */
  async recap(userId: string, code: string, now = new Date()): Promise<Recap> {
    const season = await this.prisma.season.findUnique({ where: { code } });
    if (!season || season.startsAt > now) {
      throw new NotFoundException({ code: 'SEASON_NOT_FOUND', message: 'No such season' });
    }
    const from = season.startsAt;
    const to = season.endsAt < now ? season.endsAt : now;

    const [answers, letters, plays, xp] = await Promise.all([
      this.prisma.$queryRaw<{ name: string; score: number }[]>`
        SELECT u.display_name AS name, a.score
        FROM quiz_answers a
        JOIN quizzes q ON q.id = a.quiz_id
        JOIN users u ON u.id = a.user_id
        WHERE q.author_id = ${userId}::uuid AND a.user_id <> ${userId}::uuid
          AND a.created_at >= ${from} AND a.created_at < ${to}
        ORDER BY a.score DESC, a.created_at ASC`,
      this.prisma.letter.count({
        where: {
          box: { ownerId: userId },
          status: 'visible',
          createdAt: { gte: from, lt: to },
        },
      }),
      this.prisma.gameSession.count({
        where: {
          userId,
          status: 'completed',
          suspicious: false,
          completedAt: { gte: from, lt: to },
        },
      }),
      this.prisma.xpTransaction.aggregate({
        where: {
          userId,
          amount: { gt: 0 },
          reason: { not: 'user_merge' },
          createdAt: { gte: from, lt: to },
        },
        _sum: { amount: true },
      }),
    ]);
    return {
      season: {
        code: season.code,
        names: season.names as Record<string, string>,
        startsAt: season.startsAt.toISOString(),
        endsAt: season.endsAt.toISOString(),
      },
      friendsAnswered: answers.length,
      bestFriend: answers[0]?.name ?? null,
      lettersReceived: letters,
      plays,
      xp: xp._sum.amount ?? 0,
    };
  }
}
