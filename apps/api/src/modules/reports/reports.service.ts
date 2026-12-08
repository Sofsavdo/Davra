import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';

export type ReportKind = 'prizes' | 'ads' | 'finance';
export type ColType = 'text' | 'int' | 'uzs' | 'pct';

export interface Report {
  kind: ReportKind;
  days: number;
  columns: { key: string; type: ColType }[];
  rows: Record<string, string | number>[];
  /** Totals row for the number columns; absent when it makes no sense. */
  totals: Record<string, number> | null;
  chart: { labels: string[]; series: { key: string; values: number[] }[] };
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
}
