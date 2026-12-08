import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const DAY = 86_400_000;
export const RETENTION_DAYS = [1, 7, 30] as const;

export interface Overview {
  periodDays: number;
  /** TZ 11 North Star: creators whose own content got answers from 3+ different people in 7 days. */
  northStar: { activeCreators: number };
  kFactor: {
    daily: { day: string; referredSignups: number; activeUsers: number; k: number }[];
    weekly: { referredSignups: number; activeUsers: number; k: number };
  };
  retention: { day: number; eligible: number; retained: number; rate: number }[];
  funnels: { objectType: string; event: string; count: number }[];
  games: {
    game: string;
    started: number;
    completed: number;
    completionRate: number;
    avgDurationMs: number;
    suspicious: number;
  }[];
  duels: { created: number; accepted: number; acceptRate: number };
  rooms: { finished: number; avgPlayers: number };
}

const ratio = (a: number, b: number) => (b === 0 ? 0 : Math.round((a / b) * 1000) / 1000);

/** Aggregates only: nothing here names a person, so the Analyst role may read it (TZ 8.1, 11.2). */
@Injectable()
export class AnalyticsReportService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(days = 14, now = new Date()): Promise<Overview> {
    const since = new Date(now.getTime() - days * DAY);
    const weekAgo = new Date(now.getTime() - 7 * DAY);

    const [star, kDaily, kWeek, retention, funnels, games, duels, rooms] = await Promise.all([
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT count(DISTINCT uid)::int AS n FROM (
          SELECT q.author_id AS uid FROM quiz_answers a JOIN quizzes q ON q.id = a.quiz_id
            WHERE a.created_at >= ${weekAgo} AND a.user_id <> q.author_id
            GROUP BY q.author_id HAVING count(DISTINCT a.user_id) >= 3
          UNION ALL
          SELECT b.owner_id FROM letters l JOIN letter_boxes b ON b.id = l.box_id
            WHERE l.created_at >= ${weekAgo} AND l.author_id <> b.owner_id
            GROUP BY b.owner_id HAVING count(DISTINCT l.author_id) >= 3
          UNION ALL
          SELECT d.creator_id FROM duel_plays p JOIN duels d ON d.id = p.duel_id
            WHERE p.created_at >= ${weekAgo} AND p.user_id <> d.creator_id
            GROUP BY d.creator_id HAVING count(DISTINCT p.user_id) >= 3
        ) s`,
      this.prisma.$queryRaw<{ day: string; referred: number; active: number }[]>`
        WITH days AS (
          SELECT generate_series(
            ((${since}::timestamptz) AT TIME ZONE 'Asia/Tashkent')::date,
            ((${now}::timestamptz) AT TIME ZONE 'Asia/Tashkent')::date, interval '1 day')::date AS d),
        ref AS (
          SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d, count(*)::int AS n
          FROM users WHERE created_at >= ${since} AND signup_ref_user_id IS NOT NULL GROUP BY 1),
        act AS (
          SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d, count(DISTINCT user_id)::int AS n
          FROM analytics_events WHERE name = 'app_open' AND created_at >= ${since} AND user_id IS NOT NULL GROUP BY 1)
        SELECT to_char(days.d, 'YYYY-MM-DD') AS day, COALESCE(ref.n, 0) AS referred, COALESCE(act.n, 0) AS active
        FROM days LEFT JOIN ref ON ref.d = days.d LEFT JOIN act ON act.d = days.d ORDER BY days.d`,
      this.prisma.$queryRaw<{ referred: number; active: number }[]>`
        SELECT
          (SELECT count(*)::int FROM users WHERE created_at >= ${weekAgo} AND signup_ref_user_id IS NOT NULL) AS referred,
          (SELECT count(DISTINCT user_id)::int FROM analytics_events
             WHERE name = 'app_open' AND created_at >= ${weekAgo} AND user_id IS NOT NULL) AS active`,
      this.prisma.$queryRaw<{ n: number; eligible: number; retained: number }[]>`
        WITH today AS (SELECT ((${now}::timestamptz) AT TIME ZONE 'Asia/Tashkent')::date AS t),
        cohort AS (
          SELECT id, (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d0 FROM users
          WHERE created_at >= ${new Date(now.getTime() - 70 * DAY)} AND status = 'active'),
        act AS (
          SELECT DISTINCT user_id, (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d
          FROM analytics_events WHERE name = 'app_open' AND created_at >= ${new Date(now.getTime() - 71 * DAY)}
            AND user_id IS NOT NULL)
        SELECT n.n,
          count(*) FILTER (WHERE c.d0 <= (SELECT t FROM today) - n.n)::int AS eligible,
          count(*) FILTER (WHERE c.d0 <= (SELECT t FROM today) - n.n AND EXISTS (
            SELECT 1 FROM act a WHERE a.user_id = c.id AND a.d = c.d0 + n.n))::int AS retained
        FROM cohort c CROSS JOIN (VALUES (1), (7), (30)) AS n(n) GROUP BY n.n ORDER BY n.n`,
      this.prisma.shareEvent.groupBy({
        by: ['objectType', 'event'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<
        {
          game: string;
          started: number;
          completed: number;
          avg: number | null;
          suspicious: number;
        }[]
      >`
        SELECT game, count(*)::int AS started,
          count(*) FILTER (WHERE status = 'completed')::int AS completed,
          avg(duration_ms) FILTER (WHERE status = 'completed')::float AS avg,
          count(*) FILTER (WHERE suspicious)::int AS suspicious
        FROM game_sessions WHERE started_at >= ${since} GROUP BY game ORDER BY game`,
      this.prisma.$queryRaw<{ created: number; accepted: number }[]>`
        SELECT
          (SELECT count(*)::int FROM duels WHERE created_at >= ${since}) AS created,
          (SELECT count(*)::int FROM duel_plays p JOIN duels d ON d.id = p.duel_id
             WHERE p.created_at >= ${since} AND p.user_id <> d.creator_id) AS accepted`,
      this.prisma.$queryRaw<{ finished: number; avg: number | null }[]>`
        SELECT count(*)::int AS finished,
          avg((SELECT count(*) FROM room_members m WHERE m.room_id = r.id))::float AS avg
        FROM rooms r WHERE r.state = 'finished' AND r.created_at >= ${since}`,
    ]);

    const weekly = kWeek[0] ?? { referred: 0, active: 0 };
    return {
      periodDays: days,
      northStar: { activeCreators: star[0]?.n ?? 0 },
      kFactor: {
        daily: kDaily.map((r) => ({
          day: r.day,
          referredSignups: r.referred,
          activeUsers: r.active,
          k: ratio(r.referred, r.active),
        })),
        weekly: {
          referredSignups: weekly.referred,
          activeUsers: weekly.active,
          k: ratio(weekly.referred, weekly.active),
        },
      },
      retention: RETENTION_DAYS.map((day) => {
        const r = retention.find((x) => x.n === day);
        return {
          day,
          eligible: r?.eligible ?? 0,
          retained: r?.retained ?? 0,
          rate: ratio(r?.retained ?? 0, r?.eligible ?? 0),
        };
      }),
      funnels: funnels
        .map((f) => ({ objectType: f.objectType, event: f.event, count: f._count._all }))
        .sort((a, b) => a.objectType.localeCompare(b.objectType) || b.count - a.count),
      games: games.map((g) => ({
        game: g.game,
        started: g.started,
        completed: g.completed,
        completionRate: ratio(g.completed, g.started),
        avgDurationMs: Math.round(g.avg ?? 0),
        suspicious: g.suspicious,
      })),
      duels: {
        created: duels[0]?.created ?? 0,
        accepted: duels[0]?.accepted ?? 0,
        acceptRate: ratio(duels[0]?.accepted ?? 0, duels[0]?.created ?? 0),
      },
      rooms: {
        finished: rooms[0]?.finished ?? 0,
        avgPlayers: Math.round((rooms[0]?.avg ?? 0) * 10) / 10,
      },
    };
  }

  /** The same numbers as flat CSV rows for Excel (TZ 8.2.11). */
  toRows(o: Overview): (string | number)[][] {
    return [
      ['section', 'key', 'value', 'extra'],
      ['north_star', 'active_creators', o.northStar.activeCreators, ''],
      [
        'k_factor',
        'weekly',
        o.kFactor.weekly.k,
        `${o.kFactor.weekly.referredSignups}/${o.kFactor.weekly.activeUsers}`,
      ],
      ...o.kFactor.daily.map((d) => [
        'k_factor_daily',
        d.day,
        d.k,
        `${d.referredSignups}/${d.activeUsers}`,
      ]),
      ...o.retention.map((r) => ['retention', `D${r.day}`, r.rate, `${r.retained}/${r.eligible}`]),
      ...o.funnels.map((f) => ['funnel', `${f.objectType}:${f.event}`, f.count, '']),
      ...o.games.map((g) => [
        'game',
        g.game,
        g.completed,
        `started=${g.started};avg_ms=${g.avgDurationMs};flagged=${g.suspicious}`,
      ]),
      ['duels', 'accept_rate', o.duels.acceptRate, `${o.duels.accepted}/${o.duels.created}`],
      ['rooms', 'avg_players', o.rooms.avgPlayers, `finished=${o.rooms.finished}`],
    ];
  }
}
