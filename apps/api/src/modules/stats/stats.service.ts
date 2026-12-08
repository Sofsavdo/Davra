import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface PublicStats {
  players: number;
  fromInstagram: number;
  recent: { name: string; at: string }[];
}

const TTL_MS = 60_000;
const RECENT_LIMIT = 10;

/**
 * Home-page social proof (TZ 2.2): how many people played, how many came from
 * Instagram, and the latest players. Aggregates only; names are the public
 * display names users chose (already moderated). Cached briefly so a traffic
 * spike on the home page never turns into a query storm.
 */
@Injectable()
export class StatsService {
  private cache: { at: number; value: PublicStats } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async publicStats(now = Date.now()): Promise<PublicStats> {
    if (this.cache && now - this.cache.at < TTL_MS) return this.cache.value;
    const [players, fromInstagram, recent] = await Promise.all([
      this.prisma.user.count({ where: { status: 'active' } }),
      this.prisma.user.count({ where: { status: 'active', signupSrc: 'instagram' } }),
      this.prisma.quizAnswer.findMany({
        orderBy: { createdAt: 'desc' },
        take: RECENT_LIMIT,
        select: { createdAt: true, user: { select: { displayName: true, status: true } } },
      }),
    ]);
    const value: PublicStats = {
      players,
      fromInstagram,
      recent: recent
        .filter((r) => r.user.status === 'active')
        .map((r) => ({ name: r.user.displayName, at: r.createdAt.toISOString() })),
    };
    this.cache = { at: now, value };
    return value;
  }

  /** Test hook: drop the cache. */
  invalidate(): void {
    this.cache = null;
  }
}
