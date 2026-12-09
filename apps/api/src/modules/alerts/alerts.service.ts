import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type AlertSeverity, Prisma } from '../../generated/prisma/client';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AttentionService } from './attention.service';

export interface RaiseInput {
  kind: string;
  /** One live alert per key; a repeat updates it. */
  key: string;
  severity: 'info' | 'warn' | 'bad';
  count?: number;
  params?: Prisma.InputJsonValue;
  section: string;
}

/**
 * The alerts centre (Q55). Conditions are synced every few minutes by the worker: a live condition keeps
 * one open row up to date, a cleared one resolves it. One-off events (e.g. a gate losing people) are raised
 * with a per-day key. A new alert is also posted to `ALERTS_WEBHOOK_URL` when that is set.
 */
@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly attention: AttentionService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  /** Creates or updates the live alert for `key`. Returns true when a new one was created. */
  async raise(input: RaiseInput): Promise<boolean> {
    const count = input.count ?? 1;
    const live = await this.prisma.adminAlert.findFirst({
      where: { key: input.key, status: { not: 'resolved' } },
    });
    if (live) {
      // A worse count re-opens an acknowledged alert, so it cannot hide something that grew.
      const grew = live.status === 'acked' && count > live.count;
      await this.prisma.adminAlert.update({
        where: { id: live.id },
        data: {
          count,
          params: input.params ?? live.params ?? {},
          severity: input.severity,
          ...(grew ? { status: 'open', ackedAt: null, ackedBy: null } : {}),
        },
      });
      return false;
    }
    try {
      await this.prisma.adminAlert.create({
        data: {
          kind: input.kind,
          key: input.key,
          severity: input.severity,
          count,
          params: input.params ?? {},
          section: input.section,
        },
      });
    } catch (error) {
      // Two scans at once: the other one created it first.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return false;
      }
      throw error;
    }
    await this.post(input);
    return true;
  }

  async resolve(key: string): Promise<void> {
    await this.prisma.adminAlert.updateMany({
      where: { key, status: { not: 'resolved' } },
      data: { status: 'resolved', resolvedAt: new Date() },
    });
  }

  /** Syncs every attention condition: raise what is live, resolve what cleared. */
  async scan(now = new Date()): Promise<{ raised: number; resolved: number }> {
    const items = await this.attention.all(now);
    let raised = 0;
    let resolved = 0;
    for (const item of items) {
      const key = `cond:${item.key}`;
      if (item.count > 0) {
        if (
          await this.raise({
            kind: item.key,
            key,
            severity: item.severity,
            count: item.count,
            section: item.section,
          })
        ) {
          raised += 1;
        }
      } else {
        const before = await this.prisma.adminAlert.count({
          where: { key, status: { not: 'resolved' } },
        });
        if (before > 0) {
          await this.resolve(key);
          resolved += 1;
        }
      }
    }
    // One-off event alerts (not tied to a live condition) close themselves after three days.
    const stale = await this.prisma.adminAlert.updateMany({
      where: {
        status: { not: 'resolved' },
        NOT: { key: { startsWith: 'cond:' } },
        createdAt: { lt: new Date(now.getTime() - 3 * 86_400_000) },
      },
      data: { status: 'resolved', resolvedAt: now },
    });
    resolved += stale.count;
    return { raised, resolved };
  }

  list(status: 'live' | 'resolved') {
    return this.prisma.adminAlert.findMany({
      where: status === 'live' ? { status: { not: 'resolved' } } : { status: 'resolved' },
      orderBy: [{ severity: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
  }

  /** Number on the nav badge: live alerts nobody acknowledged yet. */
  async openCount(): Promise<number> {
    return this.prisma.adminAlert.count({ where: { status: 'open' } });
  }

  async ack(id: string, adminId: string): Promise<boolean> {
    const res = await this.prisma.adminAlert.updateMany({
      where: { id, status: 'open' },
      data: { status: 'acked', ackedBy: adminId, ackedAt: new Date() },
    });
    return res.count > 0;
  }

  async ackAll(adminId: string): Promise<number> {
    const res = await this.prisma.adminAlert.updateMany({
      where: { status: 'open' },
      data: { status: 'acked', ackedBy: adminId, ackedAt: new Date() },
    });
    return res.count;
  }

  /** Best-effort push to a chat or incident tool; a failure never blocks the alert itself. */
  private async post(input: RaiseInput): Promise<void> {
    const url = this.config.get('ALERTS_WEBHOOK_URL', { infer: true });
    if (!url) return;
    const severity: AlertSeverity = input.severity;
    try {
      await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text: `[Davra ${severity}] ${input.kind} (${input.count ?? 1})`,
          kind: input.kind,
          severity,
          count: input.count ?? 1,
          section: input.section,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      this.logger.warn(`alert webhook failed: ${(error as Error).message}`);
    }
  }
}
