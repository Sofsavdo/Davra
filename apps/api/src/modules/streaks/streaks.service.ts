import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { dayKey } from '../daily/daily-rules';
import { GameEngineService } from '../game-engine/game-engine.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UserMergeService } from '../users/user-merge.service';
import {
  addDays,
  advance,
  EMPTY_STREAK,
  freezeAvailable,
  liveStreak,
  nextMilestone,
  type StreakState,
} from './streak-rules';

type Tx = Prisma.TransactionClient;

export interface StreakView {
  current: number;
  best: number;
  playedToday: boolean;
  /** One free freeze a week keeps a run alive after a single missed day (TZ 2.3). */
  freezeAvailable: boolean;
  nextMilestone: number | null;
  rewards: { milestone: number; earnedAt: string }[];
}

const asDay = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (day: string | null): Date | null => (day ? new Date(`${day}T00:00:00Z`) : null);

/**
 * Streaks (TZ 2.3): a day counts when the person finishes a real (non-flagged) game play. Three,
 * seven and thirty days in a row earn a cosmetic reward; one missed day a week is forgiven.
 */
@Injectable()
export class StreaksService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
    private readonly notifications: NotificationsService,
    private readonly merges: UserMergeService,
  ) {}

  onModuleInit(): void {
    this.engine.onCompleted((sessionId, userId) => this.onPlay(sessionId, userId));
    this.merges.register({
      name: 'streaks',
      merge: (tx, from, to) => this.mergeUsers(tx, from, to),
    });
  }

  private async onPlay(sessionId: string, userId: string): Promise<void> {
    const session = await this.prisma.gameSession.findUnique({ where: { id: sessionId } });
    if (!session || session.status !== 'completed' || session.suspicious) return;
    await this.count(userId, dayKey(session.completedAt ?? new Date()));
  }

  /** Counts one active day; safe to repeat (the same day is counted once). */
  async count(userId: string, today: string): Promise<number[]> {
    const reached = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO streaks (user_id, updated_at) VALUES (${userId}::uuid, now())
        ON CONFLICT (user_id) DO NOTHING`;
      await tx.$queryRaw`SELECT 1 FROM streaks WHERE user_id = ${userId}::uuid FOR UPDATE`;
      const row = await tx.streak.findUniqueOrThrow({ where: { userId } });
      const step = advance(this.stateOf(row), today);
      if (step.unchanged) return [];
      await tx.streak.update({
        where: { userId },
        data: {
          current: step.state.current,
          best: step.state.best,
          lastDay: toDate(step.state.lastDay),
          startDay: toDate(step.state.startDay),
          freezeWeek: step.state.freezeWeek,
        },
      });
      for (const milestone of step.milestones) {
        await tx.streakReward.createMany({
          data: [{ userId, milestone, runStart: toDate(step.state.startDay)! }],
          skipDuplicates: true,
        });
      }
      return step.milestones;
    });
    for (const milestone of reached) {
      await this.notifications.notify(userId, 'streak_reward', { milestone });
    }
    return reached;
  }

  private stateOf(row: {
    current: number;
    best: number;
    lastDay: Date | null;
    startDay: Date | null;
    freezeWeek: string | null;
  }): StreakState {
    return {
      current: row.current,
      best: row.best,
      lastDay: asDay(row.lastDay),
      startDay: asDay(row.startDay),
      freezeWeek: row.freezeWeek,
    };
  }

  async view(userId: string, now = new Date()): Promise<StreakView> {
    const today = dayKey(now);
    const [row, rewards] = await Promise.all([
      this.prisma.streak.findUnique({ where: { userId } }),
      this.prisma.streakReward.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    ]);
    const state = row ? this.stateOf(row) : EMPTY_STREAK;
    const current = liveStreak(state, today);
    return {
      current,
      best: state.best,
      playedToday: state.lastDay === today,
      freezeAvailable: freezeAvailable(state, today),
      nextMilestone: nextMilestone(current),
      rewards: rewards.map((r) => ({
        milestone: r.milestone,
        earnedAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** Evening nudge: a run of 3+ days that has not been continued today is "burning" (TZ 2.3). */
  async remindBurning(now = new Date()): Promise<number> {
    const today = dayKey(now);
    const rows = await this.prisma.streak.findMany({
      where: { lastDay: toDate(addDays(today, -1)), current: { gte: 3 } },
      select: { userId: true, current: true },
    });
    for (const r of rows) {
      await this.notifications.notify(r.userId, 'streak_burning', { streak: r.current }, now);
    }
    return rows.length;
  }

  /** Guest -> Telegram merge (TZ 3.1): the better run survives, rewards are kept (never summed). */
  private async mergeUsers(tx: Tx, from: string, to: string): Promise<Record<string, number>> {
    const [a, b] = await Promise.all([
      tx.streak.findUnique({ where: { userId: from } }),
      tx.streak.findUnique({ where: { userId: to } }),
    ]);
    if (a && (!b || a.best > b.best || (a.best === b.best && a.current > b.current))) {
      const data = {
        current: a.current,
        best: Math.max(a.best, b?.best ?? 0),
        lastDay: a.lastDay,
        startDay: a.startDay,
        freezeWeek: a.freezeWeek,
      };
      await tx.streak.upsert({
        where: { userId: to },
        create: { userId: to, ...data },
        update: data,
      });
    }
    if (a) await tx.streak.delete({ where: { userId: from } });
    const moved = await tx.$executeRaw`
      INSERT INTO streak_rewards (id, user_id, milestone, run_start, created_at)
      SELECT gen_random_uuid(), ${to}::uuid, milestone, run_start, created_at
      FROM streak_rewards WHERE user_id = ${from}::uuid
      ON CONFLICT (user_id, milestone, run_start) DO NOTHING`;
    await tx.streakReward.deleteMany({ where: { userId: from } });
    return { rewardsMoved: moved };
  }
}
