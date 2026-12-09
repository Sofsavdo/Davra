import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';

export type ReportKind =
  | 'prizes'
  | 'ads'
  | 'finance'
  | 'moderation'
  | 'quality'
  | 'levels'
  | 'regions'
  | 'growth'
  | 'adimpact'
  | 'viral';
export type ColType = 'text' | 'int' | 'uzs' | 'pct';

export interface Report {
  kind: ReportKind;
  days: number;
  columns: { key: string; type: ColType }[];
  rows: Record<string, string | number>[];
  /** Totals row for the number columns; absent when it makes no sense. */
  totals: Record<string, number> | null;
  /** Per-day lines; null for reports that are a plain table (distributions, rankings). */
  chart: { labels: string[]; series: { key: string; values: number[] }[] } | null;
}

const TZ = 'Asia/Tashkent';
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Plain-number reports for staff (TZ 11.2): aggregates only, never a person. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly finance: FinanceService,
  ) {}

  build(kind: ReportKind, days: number): Promise<Report> {
    if (kind === 'prizes') return this.prizes(days);
    if (kind === 'ads') return this.ads(days);
    if (kind === 'moderation') return this.moderation(days);
    if (kind === 'quality') return this.quality(days);
    if (kind === 'levels') return this.levels(days);
    if (kind === 'regions') return this.regions(days);
    if (kind === 'growth') return this.growth(days);
    if (kind === 'adimpact') return this.adImpact(days);
    if (kind === 'viral') return this.viral(days);
    return this.financeReport(days);
  }

  /** `YYYY-MM-DD` labels for the last `days` local days, oldest first. */
  private labels(days: number): string[] {
    const out: string[] = [];
    const now = Date.now();
    for (let i = days - 1; i >= 0; i--) {
      out.push(new Date(now - i * 86_400_000 + 5 * 3_600_000).toISOString().slice(0, 10));
    }
    return out;
  }

  private series(labels: string[], rows: { day: string; n: number }[]): number[] {
    const by = new Map(rows.map((r) => [r.day, r.n]));
    return labels.map((l) => by.get(l) ?? 0);
  }

  private async prizes(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const [prizes, counts, given, redeemed] = await Promise.all([
      this.prisma.prize.findMany({
        include: { sponsor: { select: { name: true } }, inventory: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.voucher.groupBy({ by: ['prizeId', 'status'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
        SELECT to_char(assigned_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM vouchers WHERE assigned_at >= ${since} GROUP BY 1`),
      this.prisma.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
        SELECT to_char(created_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM voucher_events WHERE to_status = 'redeemed' AND created_at >= ${since} GROUP BY 1`),
    ]);
    const c = (prizeId: string, ...statuses: string[]) =>
      counts
        .filter((x) => x.prizeId === prizeId && statuses.includes(x.status))
        .reduce((s, x) => s + x._count._all, 0);
    const rows = prizes.map((p) => {
      const inStock = c(p.id, 'available');
      const handed = c(p.id, 'reserved', 'assigned', 'delivered');
      const used = c(p.id, 'redeemed');
      const expired = c(p.id, 'expired');
      const everGiven = handed + used + expired;
      return {
        prize: p.name,
        sponsor: p.sponsor.name,
        stock: inStock,
        handed,
        redeemed: used,
        expired,
        revoked: c(p.id, 'revoked'),
        usedRate: everGiven === 0 ? 0 : round1((used / everGiven) * 100),
      };
    });
    const sum = (k: 'stock' | 'handed' | 'redeemed' | 'expired' | 'revoked') =>
      rows.reduce((s, r) => s + r[k], 0);
    const labels = this.labels(days);
    return {
      kind: 'prizes',
      days,
      columns: [
        { key: 'prize', type: 'text' },
        { key: 'sponsor', type: 'text' },
        { key: 'stock', type: 'int' },
        { key: 'handed', type: 'int' },
        { key: 'redeemed', type: 'int' },
        { key: 'expired', type: 'int' },
        { key: 'revoked', type: 'int' },
        { key: 'usedRate', type: 'pct' },
      ],
      rows,
      totals: {
        stock: sum('stock'),
        handed: sum('handed'),
        redeemed: sum('redeemed'),
        expired: sum('expired'),
        revoked: sum('revoked'),
      },
      chart: {
        labels,
        series: [
          { key: 'given', values: this.series(labels, given) },
          { key: 'redeemed', values: this.series(labels, redeemed) },
        ],
      },
    };
  }

  private async ads(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const [stats, daily] = await Promise.all([
      this.prisma.adStat.groupBy({
        by: ['campaignId'],
        where: { day: { gte: since } },
        _sum: { impressions: true, clicks: true },
      }),
      this.prisma.adStat.groupBy({
        by: ['day'],
        where: { day: { gte: since } },
        _sum: { impressions: true, clicks: true },
      }),
    ]);
    const campaigns = await this.prisma.campaign.findMany({
      where: { OR: [{ id: { in: stats.map((s) => s.campaignId) } }, { status: 'active' }] },
      include: { sponsor: { select: { name: true } } },
      orderBy: { startsAt: 'desc' },
    });
    const by = new Map(stats.map((s) => [s.campaignId, s._sum]));
    const rows = campaigns.map((cp) => {
      const impressions = by.get(cp.id)?.impressions ?? 0;
      const clicks = by.get(cp.id)?.clicks ?? 0;
      return {
        campaign: cp.name,
        sponsor: cp.sponsor.name,
        format: cp.format,
        status: cp.status,
        impressions,
        clicks,
        ctr: impressions === 0 ? 0 : round1((clicks / impressions) * 100),
        priceUzs: cp.priceUzs,
      };
    });
    const labels = this.labels(days);
    const dayKey = (d: Date) => d.toISOString().slice(0, 10);
    const imp = daily.map((d) => ({ day: dayKey(d.day), n: d._sum.impressions ?? 0 }));
    const clk = daily.map((d) => ({ day: dayKey(d.day), n: d._sum.clicks ?? 0 }));
    const totalImp = rows.reduce((s, r) => s + r.impressions, 0);
    const totalClk = rows.reduce((s, r) => s + r.clicks, 0);
    return {
      kind: 'ads',
      days,
      columns: [
        { key: 'campaign', type: 'text' },
        { key: 'sponsor', type: 'text' },
        { key: 'format', type: 'text' },
        { key: 'status', type: 'text' },
        { key: 'impressions', type: 'int' },
        { key: 'clicks', type: 'int' },
        { key: 'ctr', type: 'pct' },
        { key: 'priceUzs', type: 'uzs' },
      ],
      rows,
      totals: {
        impressions: totalImp,
        clicks: totalClk,
        ctr: totalImp === 0 ? 0 : round1((totalClk / totalImp) * 100),
      },
      chart: {
        labels,
        series: [
          { key: 'impressions', values: this.series(labels, imp) },
          { key: 'clicks', values: this.series(labels, clk) },
        ],
      },
    };
  }

  private async financeReport(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const [summary, invoiced, received] = await Promise.all([
      this.finance.summary(),
      this.prisma.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
        SELECT to_char(issued_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, coalesce(sum(amount_uzs), 0)::int AS n
        FROM invoices WHERE status <> 'cancelled' AND issued_at >= ${since} GROUP BY 1`),
      this.prisma.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
        SELECT to_char(received_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, coalesce(sum(amount_uzs), 0)::int AS n
        FROM payments WHERE received_at >= ${since} GROUP BY 1`),
    ]);
    const labels = this.labels(days);
    return {
      kind: 'finance',
      days,
      columns: [
        { key: 'sponsor', type: 'text' },
        { key: 'invoiced', type: 'uzs' },
        { key: 'paid', type: 'uzs' },
        { key: 'debt', type: 'uzs' },
        { key: 'overdue', type: 'uzs' },
      ],
      rows: summary.sponsors.map((s) => ({
        sponsor: s.sponsorName,
        invoiced: s.invoicedUzs,
        paid: s.paidUzs,
        debt: s.debtUzs,
        overdue: s.overdueUzs,
      })),
      totals: {
        invoiced: summary.totals.invoicedUzs,
        paid: summary.totals.paidUzs,
        debt: summary.totals.debtUzs,
        overdue: summary.totals.overdueUzs,
      },
      chart: {
        labels,
        series: [
          { key: 'invoicedDaily', values: this.series(labels, invoiced) },
          { key: 'receivedDaily', values: this.series(labels, received) },
        ],
      },
    };
  }

  /** Reports by reason, how many different things were reported, and the per-day flow. */
  private async moderation(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const [byReason, perDay, targets] = await Promise.all([
      this.prisma.report.groupBy({
        by: ['reason'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
        SELECT to_char(created_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM reports WHERE created_at >= ${since} GROUP BY 1`),
      this.prisma.$queryRaw<{ reason: string; n: number }[]>(Prisma.sql`
        SELECT reason::text AS reason, count(DISTINCT (target_type, target_id))::int AS n
        FROM reports WHERE created_at >= ${since} GROUP BY 1`),
    ]);
    const distinct = new Map(targets.map((t) => [t.reason, t.n]));
    const rows = byReason
      .map((r) => ({
        reason: r.reason,
        reports: r._count._all,
        targets: distinct.get(r.reason) ?? 0,
      }))
      .sort((a, b) => b.reports - a.reports);
    const labels = this.labels(days);
    return {
      kind: 'moderation',
      days,
      columns: [
        { key: 'reason', type: 'text' },
        { key: 'reports', type: 'int' },
        { key: 'targets', type: 'int' },
      ],
      rows,
      totals: {
        reports: rows.reduce((s, r) => s + r.reports, 0),
        targets: rows.reduce((s, r) => s + r.targets, 0),
      },
      chart: { labels, series: [{ key: 'reports', values: this.series(labels, perDay) }] },
    };
  }

  /** How BIZ questions perform: the busiest ones with how often friends guess right, flagged when lopsided. */
  private async quality(days: number): Promise<Report> {
    void days;
    const questions = await this.prisma.bizQuestion.findMany({
      where: { friendAnswers: { gt: 0 } },
      orderBy: { friendAnswers: 'desc' },
      take: 50,
      select: {
        text: true,
        lang: true,
        section: true,
        status: true,
        friendAnswers: true,
        friendCorrect: true,
      },
    });
    const MIN = 30;
    const rows = questions.map((q) => {
      const rate = round1((q.friendCorrect / q.friendAnswers) * 100);
      return {
        question: q.text,
        lang: q.lang,
        section: q.section,
        status: q.status,
        answers: q.friendAnswers,
        correctRate: rate,
        flag: q.friendAnswers < MIN ? 'few' : rate >= 90 ? 'easy' : rate <= 15 ? 'hard' : 'ok',
      };
    });
    return {
      kind: 'quality',
      days,
      columns: [
        { key: 'question', type: 'text' },
        { key: 'lang', type: 'text' },
        { key: 'section', type: 'text' },
        { key: 'status', type: 'text' },
        { key: 'answers', type: 'int' },
        { key: 'correctRate', type: 'pct' },
        { key: 'flag', type: 'text' },
      ],
      rows,
      totals: null,
      chart: null,
    };
  }

  /** How many people are on each level (the level comes from the XP journal). */
  private async levels(days: number): Promise<Report> {
    const grouped = await this.prisma.userLevel.groupBy({
      by: ['level'],
      _count: { _all: true },
      orderBy: { level: 'asc' },
    });
    const total = grouped.reduce((s, g) => s + g._count._all, 0);
    const rows = grouped.map((g) => ({
      level: g.level,
      users: g._count._all,
      share: total === 0 ? 0 : round1((g._count._all / total) * 100),
    }));
    return {
      kind: 'levels',
      days,
      columns: [
        { key: 'level', type: 'int' },
        { key: 'users', type: 'int' },
        { key: 'share', type: 'pct' },
      ],
      rows,
      totals: { users: total },
      chart: null,
    };
  }

  /** People per region: all, new in the period and active this week. */
  private async regions(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const week = new Date(Date.now() - 7 * 86_400_000);
    const [all, fresh, active] = await Promise.all([
      this.prisma.user.groupBy({
        by: ['regionCode'],
        where: { mergedIntoId: null },
        _count: { _all: true },
      }),
      this.prisma.user.groupBy({
        by: ['regionCode'],
        where: { mergedIntoId: null, createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.user.groupBy({
        by: ['regionCode'],
        where: { mergedIntoId: null, lastActiveAt: { gte: week } },
        _count: { _all: true },
      }),
    ]);
    const m = (rows: { regionCode: string | null; _count: { _all: number } }[]) =>
      new Map(rows.map((r) => [r.regionCode ?? '', r._count._all]));
    const f = m(fresh);
    const a = m(active);
    const rows = all
      .map((r) => ({
        region: r.regionCode ?? '',
        users: r._count._all,
        newUsers: f.get(r.regionCode ?? '') ?? 0,
        activeWeek: a.get(r.regionCode ?? '') ?? 0,
      }))
      .sort((x, y) => y.users - x.users);
    return {
      kind: 'regions',
      days,
      columns: [
        { key: 'region', type: 'text' },
        { key: 'users', type: 'int' },
        { key: 'newUsers', type: 'int' },
        { key: 'activeWeek', type: 'int' },
      ],
      rows,
      totals: {
        users: rows.reduce((s, r) => s + r.users, 0),
        newUsers: rows.reduce((s, r) => s + r.newUsers, 0),
        activeWeek: rows.reduce((s, r) => s + r.activeWeek, 0),
      },
      chart: null,
    };
  }

  /** Where new people come from and how many of them came back the next day or later. */
  private async growth(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const [bySource, perDay] = await Promise.all([
      this.prisma.$queryRaw<{ source: string; users: number; returned: number }[]>(Prisma.sql`
        SELECT coalesce(signup_src, 'direct') AS source, count(*)::int AS users,
               count(*) FILTER (WHERE last_active_at >= created_at + interval '1 day')::int AS returned
        FROM users WHERE merged_into_id IS NULL AND created_at >= ${since} GROUP BY 1`),
      this.prisma.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
        SELECT to_char(created_at AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, count(*)::int AS n
        FROM users WHERE merged_into_id IS NULL AND created_at >= ${since} GROUP BY 1`),
    ]);
    const rows = bySource
      .map((r) => ({
        source: r.source,
        users: r.users,
        returned: r.returned,
        returnRate: r.users === 0 ? 0 : round1((r.returned / r.users) * 100),
      }))
      .sort((a, b) => b.users - a.users);
    const users = rows.reduce((s, r) => s + r.users, 0);
    const returned = rows.reduce((s, r) => s + r.returned, 0);
    const labels = this.labels(days);
    return {
      kind: 'growth',
      days,
      columns: [
        { key: 'source', type: 'text' },
        { key: 'users', type: 'int' },
        { key: 'returned', type: 'int' },
        { key: 'returnRate', type: 'pct' },
      ],
      rows,
      totals: {
        users,
        returned,
        returnRate: users === 0 ? 0 : round1((returned / users) * 100),
      },
      chart: { labels, series: [{ key: 'newUsers', values: this.series(labels, perDay) }] },
    };
  }

  /**
   * Does the web ad network change how people behave (Q13)? Players who signed up while the network
   * was on are split by the stored test group (about 10 % are `control` and never see the ad). Only
   * players at least a day old are counted so "came back" has had time to happen. Two groups are
   * comparable only when both are large; `enough` says so.
   */
  private async adImpact(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const matured = new Date(Date.now() - 86_400_000);
    const week = new Date(Date.now() - 7 * 86_400_000);
    const raw = await this.prisma.$queryRaw<
      { grp: string; users: number; returned: number; active: number; plays: number }[]
    >(Prisma.sql`
      SELECT u.ad_group AS grp, count(*)::int AS users,
             count(*) FILTER (WHERE u.last_active_at >= u.created_at + interval '1 day')::int AS returned,
             count(*) FILTER (WHERE u.last_active_at >= ${week})::int AS active,
             coalesce(sum((SELECT count(*) FROM game_sessions g
                           WHERE g.user_id = u.id AND g.status = 'completed')), 0)::int AS plays
      FROM users u
      WHERE u.merged_into_id IS NULL AND u.ad_group IS NOT NULL
        AND u.created_at >= ${since} AND u.created_at <= ${matured}
      GROUP BY 1`);
    const by = new Map(raw.map((r) => [r.grp, r]));
    const row = (grp: 'network' | 'control') => {
      const r = by.get(grp) ?? { users: 0, returned: 0, active: 0, plays: 0 };
      return {
        group: grp,
        users: r.users,
        returned: r.returned,
        returnRate: r.users === 0 ? 0 : round1((r.returned / r.users) * 100),
        activeWeek: r.active,
        activeRate: r.users === 0 ? 0 : round1((r.active / r.users) * 100),
        plays: r.plays,
      };
    };
    const rows = [row('network'), row('control')];
    const MIN_GROUP = 200;
    return {
      kind: 'adimpact',
      days,
      columns: [
        { key: 'group', type: 'text' },
        { key: 'users', type: 'int' },
        { key: 'returned', type: 'int' },
        { key: 'returnRate', type: 'pct' },
        { key: 'activeWeek', type: 'int' },
        { key: 'activeRate', type: 'pct' },
        { key: 'plays', type: 'int' },
      ],
      rows,
      totals: {
        users: rows[0]!.users + rows[1]!.users,
        returnRateGap: round1(rows[0]!.returnRate - rows[1]!.returnRate),
        enough: rows.every((r) => r.users >= MIN_GROUP) ? 1 : 0,
      },
      chart: null,
    };
  }

  /**
   * The core loop in numbers: a friend answers a test, then writes a secret letter to the author and/or
   * makes their own test. Counts people in the period; the two "after answering" steps are shares of
   * the people who answered. `northStar` is the TZ 11 headline: authors who got 3+ friends in 7 days.
   */
  private async viral(days: number): Promise<Report> {
    const since = new Date(Date.now() - days * 86_400_000);
    const week = new Date(Date.now() - 7 * 86_400_000);
    const [[funnel], [star], perDay] = await Promise.all([
      this.prisma.$queryRaw<
        { quizzes: number; answerers: number; letter_after: number; create_after: number }[]
      >(Prisma.sql`
        WITH a AS (
          SELECT qa.user_id, qa.created_at, q.author_id
          FROM quiz_answers qa JOIN quizzes q ON q.id = qa.quiz_id
          WHERE qa.created_at >= ${since} AND qa.user_id <> q.author_id)
        SELECT
          (SELECT count(*) FROM quizzes WHERE status = 'published' AND published_at >= ${since})::int AS quizzes,
          (SELECT count(DISTINCT user_id) FROM a)::int AS answerers,
          (SELECT count(DISTINCT a.user_id) FROM a
             JOIN letter_boxes b ON b.owner_id = a.author_id
             JOIN letters l ON l.box_id = b.id AND l.author_id = a.user_id AND l.created_at >= a.created_at
          )::int AS letter_after,
          (SELECT count(DISTINCT a.user_id) FROM a
             JOIN quizzes mine ON mine.author_id = a.user_id AND mine.status = 'published'
                              AND mine.published_at >= a.created_at
          )::int AS create_after`),
      this.prisma.$queryRaw<{ stars: number }[]>(Prisma.sql`
        SELECT count(*)::int AS stars FROM (
          SELECT q.author_id FROM quiz_answers qa JOIN quizzes q ON q.id = qa.quiz_id
          WHERE qa.created_at >= ${week} AND qa.user_id <> q.author_id
          GROUP BY q.author_id HAVING count(DISTINCT qa.user_id) >= 3) t`),
      this.prisma.$queryRaw<{ day: string; k: string; n: number }[]>(Prisma.sql`
        SELECT to_char(d AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, k, count(*)::int AS n FROM (
          SELECT created_at AS d, 'answers' AS k FROM quiz_answers WHERE created_at >= ${since}
          UNION ALL SELECT created_at, 'letters' FROM letters WHERE created_at >= ${since}
          UNION ALL SELECT published_at, 'newQuizzes' FROM quizzes
                    WHERE status = 'published' AND published_at >= ${since}) x
        GROUP BY 1, 2`),
    ]);
    const f = funnel ?? { quizzes: 0, answerers: 0, letter_after: 0, create_after: 0 };
    const share = (n: number) => (f.answerers === 0 ? 0 : round1((n / f.answerers) * 100));
    const labels = this.labels(days);
    const line = (k: string) =>
      this.series(
        labels,
        perDay.filter((r) => r.k === k).map((r) => ({ day: r.day, n: r.n })),
      );
    return {
      kind: 'viral',
      days,
      columns: [
        { key: 'step', type: 'text' },
        { key: 'people', type: 'int' },
        { key: 'rate', type: 'pct' },
      ],
      rows: [
        { step: 'quizzes', people: f.quizzes },
        { step: 'answerers', people: f.answerers },
        { step: 'letterAfter', people: f.letter_after, rate: share(f.letter_after) },
        { step: 'createAfter', people: f.create_after, rate: share(f.create_after) },
        { step: 'northStar', people: star?.stars ?? 0 },
      ],
      totals: null,
      chart: {
        labels,
        series: [
          { key: 'answers', values: line('answers') },
          { key: 'letters', values: line('letters') },
          { key: 'newQuizzes', values: line('newQuizzes') },
        ],
      },
    };
  }
}
