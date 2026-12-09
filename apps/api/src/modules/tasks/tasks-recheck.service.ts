import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { type TaskState } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { AlertsService } from '../alerts/alerts.service';
import { TasksService } from './tasks.service';

const BATCH = 200;
const H24 = 24 * 3600_000;
const D7 = 7 * 86_400_000;
export const MIN_ABANDONMENT_SAMPLE = 50;
export const ABANDONMENT_THRESHOLD = 0.2;

/**
 * Background re-checks of channel tasks (TZ 5.1): 24 hours and 7 days after passing. A person who left
 * loses the task's XP; a join request or a failed check that turns into membership earns it. Telegram
 * allows ~30 requests/s, so a run handles a bounded batch and the next run continues.
 */
@Injectable()
export class TasksRecheckService {
  private readonly logger = new Logger(TasksRecheckService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
    private readonly alertsCentre: AlertsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async run(now = new Date()): Promise<{ rechecked: number; alerts: number }> {
    let rechecked = 0;
    for (const stage of ['24h', '7d'] as const) {
      const age = stage === '24h' ? H24 : D7;
      const states: TaskState[] =
        stage === '24h'
          ? ['verified', 'join_requested', 'skipped']
          : ['verified', 'join_requested', 'skipped', 'revoked'];
      const due = await this.prisma.taskCompletion.findMany({
        where: {
          state: { in: states },
          task: { kind: 'telegram_channel' },
          passedAt: { lte: new Date(now.getTime() - age) },
          ...(stage === '24h' ? { recheck24At: null } : { recheck7dAt: null }),
        },
        include: {
          task: { select: { channel: true } },
          user: { select: { telegramIdentity: { select: { telegramId: true } } } },
        },
        orderBy: { passedAt: 'asc' },
        take: BATCH,
      });
      for (const row of due) {
        const telegramId = row.user.telegramIdentity?.telegramId;
        if (!telegramId || !row.task.channel) continue;
        const verdict = await this.tasks.membership(row.task.channel, telegramId);
        // A failed check is retried next run instead of being counted as a departure.
        if (verdict === 'unknown') continue;
        const stillIn = verdict === 'member';
        await this.prisma.taskCompletion.update({
          where: { id: row.id },
          data:
            stage === '24h'
              ? { recheck24At: now, stillIn24: stillIn }
              : { recheck7dAt: now, stillIn7d: stillIn },
        });
        if (stillIn && (row.state === 'join_requested' || row.state === 'skipped')) {
          await this.tasks.upgrade(row.id);
        } else if (!stillIn && row.state === 'verified') {
          await this.tasks.revoke(row.id, now);
        }
        rechecked++;
      }
    }
    return { rechecked, alerts: await this.abandonmentAlerts(now) };
  }

  /** More than 20% of those who passed the gate never created anything: tell the admins (TZ 5.1). */
  async abandonmentAlerts(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - H24);
    const gates = await this.prisma.sponsorTask.findMany({
      where: { required: true, active: true },
      select: { id: true, channel: true },
    });
    let alerts = 0;
    for (const gate of gates) {
      const [sample, abandoned] = await Promise.all([
        this.prisma.taskCompletion.count({
          where: { taskId: gate.id, state: 'verified', passedAt: { lte: cutoff } },
        }),
        this.prisma.taskCompletion.count({
          where: {
            taskId: gate.id,
            state: 'verified',
            passedAt: { lte: cutoff },
            createdContentAt: null,
          },
        }),
      ]);
      if (sample < MIN_ABANDONMENT_SAMPLE || abandoned / sample <= ABANDONMENT_THRESHOLD) continue;
      const day = now.toISOString().slice(0, 10);
      if (
        (await this.redis.set(`gate:alert:${gate.id}:${day}`, '1', 'EX', 2 * 86_400, 'NX')) !== 'OK'
      )
        continue;
      await this.prisma.auditLog.create({
        data: {
          kind: 'security',
          action: 'gate.abandonment_high',
          targetType: 'sponsor_task',
          targetId: gate.id,
          after: { channel: gate.channel, sample, abandoned, share: abandoned / sample },
        },
      });
      await this.alertsCentre.raise({
        kind: 'gateAbandonment',
        key: `gate:${gate.id}:${day}`,
        severity: 'warn',
        params: { campaign: gate.channel ?? gate.id, sample, abandoned },
        section: 'analytics',
      });
      this.logger.warn(`gate ${gate.id}: ${abandoned}/${sample} abandoned after the gate`);
      alerts++;
    }
    return alerts;
  }
}
