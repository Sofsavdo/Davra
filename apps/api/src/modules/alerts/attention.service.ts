import { Inject, Injectable } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { BROADCAST, MAINTENANCE, NOTIFICATIONS } from '../../queues/queues.module';

const DAY = 86_400_000;
/// A prize with fewer vouchers than this left counts as "running out".
export const LOW_STOCK = 10;

export type AttentionKey =
  | 'heldLetters'
  | 'reports24h'
  | 'lowStock'
  | 'overdueInvoices'
  | 'sellzenFailed'
  | 'sellzenMismatch'
  | 'reviewsPending'
  | 'failedJobs';

export interface AttentionItem {
  key: AttentionKey;
  count: number;
  section: string;
  severity: 'warn' | 'bad';
}

/** The conditions that need a human right now (TZ 8.2.1). Counts only, no personal data. */
@Injectable()
export class AttentionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS) private readonly notifications: Queue,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
    @Inject(BROADCAST) private readonly broadcast: Queue,
  ) {}

  /** Every condition with its current count, zeros included (the alerts scan needs them to resolve). */
  async all(now = new Date()): Promise<AttentionItem[]> {
    const [held, reports, lowStock, overdue, sellzen, mismatch, reviews, failedJobs] =
      await Promise.all([
        this.prisma.letter.count({ where: { status: 'held' } }),
        this.prisma.report.count({ where: { createdAt: { gte: new Date(now.getTime() - DAY) } } }),
        this.prisma.prize.count({
          where: { active: true, inventory: { is: { remaining: { lt: LOW_STOCK } } } },
        }),
        this.prisma.invoice.count({ where: { status: 'issued', dueAt: { lt: now } } }),
        this.prisma.connectorBatch.count({ where: { status: 'failed' } }),
        this.prisma.connectorBatch.count({ where: { reconcileState: 'mismatch' } }),
        this.prisma.prizeReview.count({ where: { status: 'pending' } }),
        this.failedJobs(),
      ]);
    return [
      { key: 'reviewsPending', count: reviews, section: 'reviews', severity: 'warn' },
      { key: 'heldLetters', count: held, section: 'moderation', severity: 'warn' },
      { key: 'reports24h', count: reports, section: 'moderation', severity: 'warn' },
      { key: 'lowStock', count: lowStock, section: 'prizes', severity: 'bad' },
      { key: 'overdueInvoices', count: overdue, section: 'finance', severity: 'bad' },
      { key: 'sellzenFailed', count: sellzen, section: 'prizes', severity: 'bad' },
      { key: 'sellzenMismatch', count: mismatch, section: 'prizes', severity: 'bad' },
      { key: 'failedJobs', count: failedJobs, section: 'health', severity: 'bad' },
    ];
  }

  async needed(now = new Date()): Promise<AttentionItem[]> {
    return (await this.all(now)).filter((i) => i.count > 0);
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
