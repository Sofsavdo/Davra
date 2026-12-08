import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { BROADCAST, MAINTENANCE, NOTIFICATIONS } from '../../queues/queues.module';
import { AdminGuard, Permissions } from './admin.guard';

const DAY = 86_400_000;
/// A prize with fewer vouchers than this left counts as "running out".
const LOW_STOCK = 10;

export type AttentionKey =
  'heldLetters' | 'reports24h' | 'lowStock' | 'overdueInvoices' | 'sellzenFailed' | 'failedJobs';

/** What needs a human today, and the health of the machinery behind the panel (TZ 8.2.1, 8.2.13). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminOpsController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS) private readonly notifications: Queue,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
    @Inject(BROADCAST) private readonly broadcast: Queue,
  ) {}

  /** Counts only, no personal data. Each item names the section where it is handled. */
  @Get('attention')
  @Permissions('dashboard.read')
  async attention() {
    const now = new Date();
    const [held, reports, lowStock, overdue, sellzen, failedJobs] = await Promise.all([
      this.prisma.letter.count({ where: { status: 'held' } }),
      this.prisma.report.count({ where: { createdAt: { gte: new Date(now.getTime() - DAY) } } }),
      this.prisma.prize.count({
        where: { active: true, inventory: { is: { remaining: { lt: LOW_STOCK } } } },
      }),
      this.prisma.invoice.count({ where: { status: 'issued', dueAt: { lt: now } } }),
      this.prisma.connectorBatch.count({ where: { status: 'failed' } }),
      this.failedJobs(),
    ]);
    const items: { key: AttentionKey; count: number; section: string; severity: 'warn' | 'bad' }[] =
      [
        { key: 'heldLetters', count: held, section: 'moderation', severity: 'warn' },
        { key: 'reports24h', count: reports, section: 'moderation', severity: 'warn' },
        { key: 'lowStock', count: lowStock, section: 'prizes', severity: 'bad' },
        { key: 'overdueInvoices', count: overdue, section: 'finance', severity: 'bad' },
        { key: 'sellzenFailed', count: sellzen, section: 'prizes', severity: 'bad' },
        { key: 'failedJobs', count: failedJobs, section: 'health', severity: 'bad' },
      ];
    return { items: items.filter((i) => i.count > 0), lowStockLimit: LOW_STOCK };
  }

  /** Database, queues and partner connection in plain numbers. */
  @Get('system-health')
  @Permissions('dashboard.read')
  async health() {
    const started = Date.now();
    let dbOk = true;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbOk = false;
    }
    const dbMs = Date.now() - started;
    const queues = await Promise.all(
      (
        [
          ['notifications', this.notifications],
          ['maintenance', this.maintenance],
          ['broadcast', this.broadcast],
        ] as const
      ).map(async ([name, queue]) => {
        try {
          const c = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
          return {
            name,
            ok: true,
            waiting: c.waiting ?? 0,
            active: c.active ?? 0,
            delayed: c.delayed ?? 0,
            failed: c.failed ?? 0,
          };
        } catch {
          return { name, ok: false, waiting: 0, active: 0, delayed: 0, failed: 0 };
        }
      }),
    );
    const [batches, lastBatch] = await Promise.all([
      this.prisma.connectorBatch.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.connectorBatch.findFirst({ orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      database: { ok: dbOk, ms: dbMs },
      queues,
      sellzen: {
        configured: Boolean(process.env.SELLZEN_API_URL && process.env.SELLZEN_PARTNER_KEY),
        batches: Object.fromEntries(batches.map((b) => [b.status, b._count._all])),
        lastOrderAt: lastBatch?.createdAt ?? null,
        lastStatus: lastBatch?.status ?? null,
      },
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  private async failedJobs(): Promise<number> {
    let total = 0;
    for (const q of [this.notifications, this.maintenance, this.broadcast]) {
      try {
        total += (await q.getJobCounts('failed')).failed ?? 0;
      } catch {
        // an unreachable queue is shown on the health page; it adds nothing here
      }
    }
    return total;
  }
}
