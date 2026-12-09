import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { PresenceService } from './presence.service';

const DAY = 86_400_000;
const SHARE_EVENTS = ['share_click', 'story_click', 'copy_link'];
const VOUCHER_STATUSES = [
  'available',
  'reserved',
  'assigned',
  'delivered',
  'redeemed',
  'expired',
  'revoked',
  'failed',
] as const;

const rate = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 1000) / 1000;

/**
 * Admin insights (TZ 8.2, 11): who is in the app now, who brings friends, where people come from,
 * how the share loop converts and how prize codes move. Read-only aggregates over existing journals.
 */
@Injectable()
export class InsightsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  async live(withPeople: boolean, now = Date.now()) {
    const { online, visits } = await this.presence.snapshot(now);
    const count = (pick: (v: (typeof visits)[number]) => string) => {
      const m = new Map<string, number>();
      for (const v of visits) m.set(pick(v), (m.get(pick(v)) ?? 0) + 1);
      return [...m.entries()]
        .map(([k, n]) => ({ key: k, count: n }))
        .sort((a, b) => b.count - a.count);
    };
    const minutes = visits.map((v) => Math.max(0, Math.round((now - v.since) / 60_000)));
    const avgMinutes =
      minutes.length === 0
        ? 0
        : Math.round((minutes.reduce((a, b) => a + b, 0) / minutes.length) * 10) / 10;
    const buckets = [
      { key: '0-1', min: 0, max: 1 },
      { key: '1-5', min: 1, max: 5 },
      { key: '5-15', min: 5, max: 15 },
      { key: '15-30', min: 15, max: 30 },
      { key: '30+', min: 30, max: Infinity },
    ].map((b) => ({ key: b.key, count: minutes.filter((m) => m >= b.min && m < b.max).length }));

    const since = new Date(now - DAY);
    const [today] = await this.prisma.$queryRaw<
      { active: number; signups: number; opens: number }[]
    >`
      SELECT
        (SELECT count(*)::int FROM users WHERE last_active_at >= ${since}) AS active,
        (SELECT count(*)::int FROM users WHERE created_at >= ${since}) AS signups,
        (SELECT count(*)::int FROM share_events WHERE event = 'open' AND created_at >= ${since}) AS opens`;

    let people: {
      userId: string;
      publicId: string;
      name: string;
      verified: boolean;
      place: string;
      platform: string;
      minutes: number;
      idleSec: number;
    }[] = [];
    if (withPeople && visits.length > 0) {
      const top = [...visits].sort((a, b) => a.since - b.since).slice(0, 200);
      const users = await this.prisma.user.findMany({
        where: { id: { in: top.map((v) => v.userId) } },
        select: { id: true, publicId: true, displayName: true, isTelegramVerified: true },
      });
      const byId = new Map(users.map((u) => [u.id, u]));
      people = top.flatMap((v) => {
        const u = byId.get(v.userId);
        if (!u) return [];
        return [
          {
            userId: u.id,
            publicId: u.publicId,
            name: u.displayName,
            verified: u.isTelegramVerified,
            place: v.place,
            platform: v.platform,
            minutes: Math.max(0, Math.round((now - v.since) / 60_000)),
            idleSec: Math.max(0, Math.round((now - v.seen) / 1000)),
          },
        ];
      });
    }
    return {
      online,
      sampled: visits.length < online,
      avgMinutes,
      byPlace: count((v) => v.place),
      byPlatform: count((v) => v.platform),
      duration: buckets,
      last24h: today ?? { active: 0, signups: 0, opens: 0 },
      people,
    };
  }

  async referrers(days: number, now = Date.now()) {
    const since = new Date(now - days * DAY);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        publicId: string;
        name: string;
        verified: boolean;
        invited: number;
        invitedVerified: number;
        returned: number;
        active7: number;
      }[]
    >`
      SELECT r.id, r.public_id AS "publicId", r.display_name AS name, r.is_telegram_verified AS verified,
        count(u.id)::int AS invited,
        count(u.id) FILTER (WHERE u.is_telegram_verified)::int AS "invitedVerified",
        count(u.id) FILTER (WHERE u.last_active_at >= u.created_at + interval '1 day')::int AS returned,
        count(u.id) FILTER (WHERE u.last_active_at >= ${new Date(now - 7 * DAY)})::int AS active7
      FROM users u JOIN users r ON r.id = u.signup_ref_user_id
      WHERE u.created_at >= ${since}
      GROUP BY r.id ORDER BY invited DESC, returned DESC LIMIT 50`;
    const ids = rows.map((r) => r.id);
    const shares =
      ids.length === 0
        ? []
        : await this.prisma.$queryRaw<{ id: string; shares: number; opens: number }[]>`
      SELECT x.id,
        (SELECT count(*)::int FROM share_events s
           WHERE s.user_id = x.id AND s.event = ANY(${SHARE_EVENTS}) AND s.created_at >= ${since}) AS shares,
        (SELECT count(*)::int FROM share_events s
           WHERE s.ref_user_id = x.id AND s.event = 'open' AND s.created_at >= ${since}) AS opens
      FROM unnest(${ids}::uuid[]) AS x(id)`;
    const byId = new Map(shares.map((s) => [s.id, s]));
    const [totals] = await this.prisma.$queryRaw<
      { referred: number; referrers: number; total: number }[]
    >`
      SELECT count(*) FILTER (WHERE signup_ref_user_id IS NOT NULL)::int AS referred,
        count(DISTINCT signup_ref_user_id)::int AS referrers,
        count(*)::int AS total
      FROM users WHERE created_at >= ${since}`;
    return {
      periodDays: days,
      totals: {
        referred: totals?.referred ?? 0,
        referrers: totals?.referrers ?? 0,
        newUsers: totals?.total ?? 0,
        referredShare: rate(totals?.referred ?? 0, totals?.total ?? 0),
      },
      rows: rows.map((r) => {
        const s = byId.get(r.id);
        const opens = s?.opens ?? 0;
        return {
          ...r,
          shares: s?.shares ?? 0,
          opens,
          /** Share of link opens that became a new account. */
          conversion: rate(r.invited, Math.max(opens, r.invited)),
          returnRate: rate(r.returned, r.invited),
        };
      }),
    };
  }

  async funnel(days: number, now = Date.now()) {
    const since = new Date(now - days * DAY);
    const [loop] = await this.prisma.$queryRaw<
      { shares: number; opens: number; answers: number }[]
    >`
      SELECT
        count(*) FILTER (WHERE event = ANY(${SHARE_EVENTS}))::int AS shares,
        count(*) FILTER (WHERE event = 'open')::int AS opens,
        count(*) FILTER (WHERE event = 'answer')::int AS answers
      FROM share_events WHERE created_at >= ${since}`;
    const [people] = await this.prisma.$queryRaw<
      { signups: number; verified: number; returned: number; creators: number }[]
    >`
      SELECT count(*)::int AS signups,
        count(*) FILTER (WHERE u.is_telegram_verified)::int AS verified,
        count(*) FILTER (WHERE u.last_active_at >= u.created_at + interval '1 day')::int AS returned,
        count(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM share_events s WHERE s.user_id = u.id AND s.event IN ('create', 'publish')
            AND s.created_at >= ${since}))::int AS creators
      FROM users u WHERE u.created_at >= ${since} AND u.signup_ref_user_id IS NOT NULL`;
    const steps = [
      { key: 'shares', count: loop?.shares ?? 0 },
      { key: 'opens', count: loop?.opens ?? 0 },
      { key: 'answers', count: loop?.answers ?? 0 },
      { key: 'signups', count: people?.signups ?? 0 },
      { key: 'returned', count: people?.returned ?? 0 },
      { key: 'creators', count: people?.creators ?? 0 },
    ].map((s, i, all) => ({ ...s, fromPrev: i === 0 ? 1 : rate(s.count, all[i - 1]!.count) }));

    const byObject = await this.prisma.$queryRaw<
      { objectType: string; shares: number; opens: number; answers: number; created: number }[]
    >`
      SELECT object_type AS "objectType",
        count(*) FILTER (WHERE event = ANY(${SHARE_EVENTS}))::int AS shares,
        count(*) FILTER (WHERE event = 'open')::int AS opens,
        count(*) FILTER (WHERE event = 'answer')::int AS answers,
        count(*) FILTER (WHERE event IN ('create', 'publish'))::int AS created
      FROM share_events WHERE created_at >= ${since}
      GROUP BY 1 ORDER BY opens DESC, created DESC`;
    const bySrc = await this.prisma.$queryRaw<
      { src: string; shares: number; opens: number; answers: number }[]
    >`
      SELECT COALESCE(src, 'direct') AS src,
        count(*) FILTER (WHERE event = ANY(${SHARE_EVENTS}))::int AS shares,
        count(*) FILTER (WHERE event = 'open')::int AS opens,
        count(*) FILTER (WHERE event = 'answer')::int AS answers
      FROM share_events WHERE created_at >= ${since}
      GROUP BY 1 ORDER BY opens DESC LIMIT 30`;
    return {
      periodDays: days,
      steps,
      verified: people?.verified ?? 0,
      byObject: byObject.map((o) => ({ ...o, answerRate: rate(o.answers, o.opens) })),
      bySrc: bySrc.map((s) => ({ ...s, answerRate: rate(s.answers, s.opens) })),
    };
  }

  async sources(days: number, now = Date.now()) {
    const since = new Date(now - days * DAY);
    const weekAgo = new Date(now - 7 * DAY);
    const bySrc = await this.prisma.$queryRaw<
      {
        src: string;
        signups: number;
        referred: number;
        verified: number;
        returned: number;
        active7: number;
      }[]
    >`
      SELECT COALESCE(signup_src, 'direct') AS src, count(*)::int AS signups,
        count(*) FILTER (WHERE signup_ref_user_id IS NOT NULL)::int AS referred,
        count(*) FILTER (WHERE is_telegram_verified)::int AS verified,
        count(*) FILTER (WHERE last_active_at >= created_at + interval '1 day')::int AS returned,
        count(*) FILTER (WHERE last_active_at >= ${weekAgo})::int AS active7
      FROM users WHERE created_at >= ${since}
      GROUP BY 1 ORDER BY signups DESC LIMIT 30`;
    const platforms = await this.prisma.$queryRaw<{ platform: string; users: number }[]>`
      SELECT platform, count(DISTINCT user_id)::int AS users FROM analytics_events
      WHERE name = 'app_open' AND created_at >= ${since} AND user_id IS NOT NULL
      GROUP BY 1 ORDER BY 2 DESC`;
    const daily = await this.prisma.$queryRaw<
      { day: string; signups: number; referred: number; active: number }[]
    >`
      WITH days AS (
        SELECT generate_series(
          ((${since}::timestamptz) AT TIME ZONE 'Asia/Tashkent')::date,
          ((${new Date(now)}::timestamptz) AT TIME ZONE 'Asia/Tashkent')::date, interval '1 day')::date AS d),
      su AS (
        SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d, count(*)::int AS n,
          count(*) FILTER (WHERE signup_ref_user_id IS NOT NULL)::int AS r
        FROM users WHERE created_at >= ${since} GROUP BY 1),
      act AS (
        SELECT (created_at AT TIME ZONE 'Asia/Tashkent')::date AS d, count(DISTINCT user_id)::int AS n
        FROM analytics_events WHERE name = 'app_open' AND created_at >= ${since} AND user_id IS NOT NULL
        GROUP BY 1)
      SELECT to_char(days.d, 'YYYY-MM-DD') AS day, COALESCE(su.n, 0) AS signups,
        COALESCE(su.r, 0) AS referred, COALESCE(act.n, 0) AS active
      FROM days LEFT JOIN su ON su.d = days.d LEFT JOIN act ON act.d = days.d ORDER BY days.d`;
    return {
      periodDays: days,
      bySrc: bySrc.map((s) => ({ ...s, returnRate: rate(s.returned, s.signups) })),
      platforms,
      daily,
    };
  }

  async vouchers(days: number, now = Date.now()) {
    const since = new Date(now - days * DAY);
    const prizes = await this.prisma.$queryRaw<
      ({
        id: string;
        name: string;
        code: string;
        sponsor: string;
        connector: string | null;
        tier: string | null;
        active: boolean;
        minStock: number;
        validityDays: number;
        givenPeriod: number;
        redeemedPeriod: number;
        given: number;
      } & Record<(typeof VOUCHER_STATUSES)[number], number>)[]
    >`
      SELECT p.id, p.name, p.code, s.name AS sponsor, p.connector, p.connector_tier AS tier, p.active,
        p.connector_min_stock AS "minStock", p.validity_days AS "validityDays",
        count(v.id) FILTER (WHERE v.status = 'available')::int AS available,
        count(v.id) FILTER (WHERE v.status = 'reserved')::int AS reserved,
        count(v.id) FILTER (WHERE v.status = 'assigned')::int AS assigned,
        count(v.id) FILTER (WHERE v.status = 'delivered')::int AS delivered,
        count(v.id) FILTER (WHERE v.status = 'redeemed')::int AS redeemed,
        count(v.id) FILTER (WHERE v.status = 'expired')::int AS expired,
        count(v.id) FILTER (WHERE v.status = 'revoked')::int AS revoked,
        count(v.id) FILTER (WHERE v.status = 'failed')::int AS failed,
        count(v.id) FILTER (WHERE v.assigned_at IS NOT NULL)::int AS given,
        count(v.id) FILTER (WHERE v.assigned_at >= ${since})::int AS "givenPeriod",
        count(v.id) FILTER (WHERE v.status = 'redeemed' AND v.updated_at >= ${since})::int AS "redeemedPeriod"
      FROM prizes p JOIN sponsors s ON s.id = p.sponsor_id
      LEFT JOIN vouchers v ON v.prize_id = p.id
      GROUP BY p.id, s.name ORDER BY s.name, p.name`;
    const batches = await this.prisma.$queryRaw<
      {
        id: string;
        prize: string;
        requested: number;
        imported: number;
        status: string;
        error: string | null;
        reconcileState: string | null;
        partnerRedeemed: number | null;
        createdAt: Date;
      }[]
    >`
      SELECT b.id, p.name AS prize, b.requested, b.imported, b.status::text AS status, b.error,
        b.reconcile_state AS "reconcileState", b.partner_redeemed AS "partnerRedeemed", b.created_at AS "createdAt"
      FROM connector_batches b JOIN prizes p ON p.id = b.prize_id
      ORDER BY b.created_at DESC LIMIT 15`;
    const events = await this.prisma.$queryRaw<
      {
        prize: string;
        from: string | null;
        to: string;
        actor: string;
        reason: string | null;
        at: Date;
      }[]
    >`
      SELECT p.name AS prize, e.from_status::text AS "from", e.to_status::text AS "to",
        e.actor_type AS actor, e.reason, e.created_at AS at
      FROM voucher_events e JOIN vouchers v ON v.id = e.voucher_id JOIN prizes p ON p.id = v.prize_id
      ORDER BY e.created_at DESC LIMIT 25`;
    const daily = await this.prisma.$queryRaw<{ day: string; given: number; redeemed: number }[]>`
      SELECT to_char((created_at AT TIME ZONE 'Asia/Tashkent')::date, 'YYYY-MM-DD') AS day,
        count(*) FILTER (WHERE to_status = 'assigned')::int AS given,
        count(*) FILTER (WHERE to_status = 'redeemed')::int AS redeemed
      FROM voucher_events WHERE created_at >= ${since}
      GROUP BY 1 ORDER BY 1`;
    const rows = prizes.map((p) => ({
      ...p,
      redeemRate: rate(p.redeemed, p.given),
      lowStock: p.active && p.available <= Math.max(p.minStock, 0),
    }));
    const sum = (
      k: (typeof VOUCHER_STATUSES)[number] | 'given' | 'givenPeriod' | 'redeemedPeriod',
    ) => rows.reduce((a, r) => a + r[k], 0);
    return {
      periodDays: days,
      sellzen: {
        configured:
          !!this.config.get('SELLZEN_API_URL', { infer: true }) &&
          !!this.config.get('SELLZEN_PARTNER_KEY', { infer: true }),
        prizes: rows.filter((r) => r.connector === 'sellzen').length,
        failedBatches: batches.filter((b) => b.status === 'failed').length,
        mismatches: batches.filter((b) => b.reconcileState === 'mismatch').length,
      },
      totals: {
        available: sum('available'),
        given: sum('given'),
        redeemed: sum('redeemed'),
        expired: sum('expired'),
        givenPeriod: sum('givenPeriod'),
        redeemedPeriod: sum('redeemedPeriod'),
        redeemRate: rate(sum('redeemed'), sum('given')),
      },
      prizes: rows,
      batches,
      events,
      daily,
    };
  }
}
