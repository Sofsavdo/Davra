import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { type Redis } from 'ioredis';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { NOTIFICATIONS } from '../../queues/queues.module';
import {
  decide,
  digestDelayMs,
  localDayKey,
  policyFor,
  QUEUE_PRIORITY,
} from './notification-policy';

export type NotifyOutcome = 'queued' | 'batched' | 'skipped';

/** True when the bot may write to this Telegram user (TZ 3.3: blocked users leave the queue). */
export function canMessage(identity: {
  botStartedAt: Date | null;
  writeAccessAt: Date | null;
  botBlockedAt: Date | null;
}): boolean {
  return (
    (identity.botStartedAt !== null || identity.writeAccessAt !== null) &&
    identity.botBlockedAt === null
  );
}

/**
 * Entry point for every bot notification (TZ 9.2). Applies reachability and daily caps, writes the
 * outbox row and hands delivery to the queue. Never throws into the calling product flow.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(NOTIFICATIONS) private readonly queue: Queue,
  ) {}

  async notify(
    userId: string,
    kind: string,
    payload: Prisma.InputJsonObject,
    now = new Date(),
  ): Promise<NotifyOutcome> {
    try {
      return await this.enqueue(userId, kind, payload, now);
    } catch (error) {
      this.logger.warn(
        `notification ${kind} for ${userId} not queued: ${(error as Error).message}`,
      );
      return 'skipped';
    }
  }

  private async enqueue(
    userId: string,
    kind: string,
    payload: Prisma.InputJsonObject,
    now: Date,
  ): Promise<NotifyOutcome> {
    const policy = policyFor(kind);
    const base = { userId, kind, priority: policy.priority, payload };
    const identity = await this.prisma.telegramIdentity.findUnique({
      where: { userId },
      select: { botStartedAt: true, writeAccessAt: true, botBlockedAt: true },
    });
    if (!identity || !canMessage(identity)) {
      await this.prisma.notification.create({
        data: { ...base, status: 'skipped', reason: identity ? 'bot_unreachable' : 'no_telegram' },
      });
      return 'skipped';
    }

    // Atomic per-user/kind/day counter, so parallel events cannot exceed the cap.
    const day = localDayKey(now);
    const counterKey = `notify:${userId}:${kind}:${day}`;
    const already = (await this.redis.incr(counterKey)) - 1;
    if (already === 0) await this.redis.expire(counterKey, 2 * 86_400);

    const decision = decide(policy, already);
    if (decision === 'skip') {
      await this.prisma.notification.create({
        data: { ...base, status: 'skipped', reason: 'daily_cap' },
      });
      return 'skipped';
    }
    if (decision === 'digest') {
      await this.prisma.notification.create({ data: { ...base, status: 'batched' } });
      await this.queue.add(
        'digest',
        { userId, kind, day },
        {
          jobId: `digest:${userId}:${kind}:${day}`,
          delay: digestDelayMs(now),
          priority: QUEUE_PRIORITY.service,
        },
      );
      return 'batched';
    }
    const row = await this.prisma.notification.create({ data: { ...base, status: 'pending' } });
    await this.queue.add(
      'send',
      { id: row.id },
      {
        jobId: row.id,
        priority: QUEUE_PRIORITY[policy.priority],
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );
    return 'queued';
  }
}
