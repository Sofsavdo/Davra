import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type AnalyticsEvent, type AnalyticsPlatform } from '@davra/shared';
import { type EnvVars } from '../../config/env';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface EmitOptions {
  userId?: string | null;
  src?: string | null;
  platform?: AnalyticsPlatform;
  /** Small, non-personal facts only (a game code, a count). Never names or free text. */
  props?: Record<string, string | number | boolean | null>;
}

const POSTHOG_TIMEOUT_MS = 3_000;

/**
 * Product events (TZ 11, docs/events.md). Emitting never blocks or breaks a request: failures are
 * logged and dropped. When POSTHOG_API_KEY is set the event is also sent to PostHog, keyed by an
 * opaque user id (never a name, email or Telegram id).
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  /** Fire and forget. */
  emit(name: AnalyticsEvent, opts: EmitOptions = {}): void {
    void this.record(name, opts).catch((e: unknown) =>
      this.logger.warn(`analytics ${name} dropped: ${(e as Error).message}`),
    );
  }

  /** Awaitable variant for tests and for callers that need the row stored. */
  async record(name: AnalyticsEvent, opts: EmitOptions = {}): Promise<void> {
    await this.prisma.analyticsEvent.create({
      data: {
        name,
        userId: opts.userId ?? null,
        src: opts.src ?? null,
        platform: opts.platform ?? 'server',
        props: (opts.props ?? {}) as Prisma.InputJsonObject,
      },
    });
    await this.forward(name, opts);
  }

  private async forward(name: AnalyticsEvent, opts: EmitOptions): Promise<void> {
    const key = this.config.get('POSTHOG_API_KEY', { infer: true });
    if (!key) return;
    const host = (
      this.config.get('POSTHOG_HOST', { infer: true }) ?? 'https://eu.i.posthog.com'
    ).replace(/\/$/, '');
    try {
      await fetch(`${host}/capture/`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          api_key: key,
          event: name,
          distinct_id: opts.userId ?? 'anonymous',
          properties: { ...opts.props, src: opts.src ?? null, platform: opts.platform ?? 'server' },
        }),
        signal: AbortSignal.timeout(POSTHOG_TIMEOUT_MS),
      });
    } catch (e) {
      this.logger.warn(`posthog forward failed: ${(e as Error).message}`);
    }
  }

  /** Worker job: keeps monthly partitions ready for the next three months (TZ 9.3). */
  async ensurePartitions(now = new Date()): Promise<{ created: number }> {
    let created = 0;
    for (const table of ['analytics_events', 'share_events']) {
      for (let i = 0; i <= 3; i += 1) {
        const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
        const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i + 1, 1));
        const suffix = `${from.getUTCFullYear()}${String(from.getUTCMonth() + 1).padStart(2, '0')}`;
        const name = `${table}_${suffix}`;
        const exists = await this.prisma.$queryRaw<{ n: number }[]>`
          SELECT 1 AS n FROM pg_class WHERE relname = ${name}`;
        if (exists.length > 0) continue;
        try {
          await this.prisma.$executeRawUnsafe(
            `CREATE TABLE "${name}" PARTITION OF "${table}" FOR VALUES FROM ('${from.toISOString()}') TO ('${to.toISOString()}')`,
          );
          created += 1;
        } catch (e) {
          // Rows already sit in the default partition for that month: needs a manual move.
          this.logger.error(`partition ${name} not created: ${(e as Error).message}`);
        }
      }
    }
    return { created };
  }
}
