import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { GrammyError } from 'grammy';
import { Redis } from 'ioredis';
import { type Prisma, type TaskKind, type TaskState } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { BotService } from '../bot/bot.service';
import { XpService } from '../game-engine/xp.service';
import { CampaignsService } from '../sponsors/campaigns.service';
import { UserMergeService } from '../users/user-merge.service';

/** At most two mandatory channels at a time (TZ 5.1). */
export const MAX_GATE_CHANNELS = 2;
/** `getChatMember` result cache (TZ 5.1). */
export const CHECK_CACHE_SEC = 30 * 60;
/** An Instagram task can be confirmed only this long after its link was opened. */
export const INSTAGRAM_MIN_OPEN_MS = 5_000;
/** XP journal source of every task row: leagues and prize standings leave it out. */
export const TASK_XP_SOURCE = 'sponsor_task';
/** Active tasks change rarely; each instance keeps them this long. */
const TASKS_CACHE_MS = 30_000;

export type MemberCheck = 'member' | 'not_member' | 'unknown';

const MEMBER_STATUSES = new Set(['creator', 'administrator', 'member']);
/** States that let a person past a mandatory channel. */
export const GATE_PASSED: TaskState[] = ['verified', 'join_requested', 'skipped'];
/** States that count as finished for the task limit and the sponsor report. */
const COUNTED: TaskState[] = ['verified', 'done', 'join_requested', 'revoked'];

export interface ActiveTask {
  id: string;
  kind: TaskKind;
  sponsorId: string | null;
  sponsorName: string | null;
  campaignId: string | null;
  channel: string | null;
  url: string;
  titles: Record<string, string>;
  xp: number;
  required: boolean;
}

/** What a person sees for one task. */
export interface TaskView {
  id: string;
  kind: TaskKind;
  sponsor: string | null;
  titles: Record<string, string>;
  url: string;
  xp: number;
  required: boolean;
  /** `todo`, `opened` (Instagram link opened), `pending` (join request / check failed), `done`, `revoked`. */
  status: 'todo' | 'opened' | 'pending' | 'done' | 'revoked';
}

export interface CompleteResult {
  status: TaskView['status'];
  /** XP added by this call (0 when nothing new was granted). */
  xpGranted: number;
  /** Telegram could not answer: try again later. */
  checkFailed?: boolean;
}

function viewStatus(state: TaskState | undefined): TaskView['status'] {
  switch (state) {
    case undefined:
      return 'todo';
    case 'opened':
      return 'opened';
    case 'verified':
    case 'done':
      return 'done';
    case 'revoked':
      return 'revoked';
    default:
      return 'pending';
  }
}

/** `@Name` and `@name` are the same channel. */
export function normalizeChannel(channel: string): string {
  return channel.startsWith('@') ? channel.toLowerCase() : channel;
}

/**
 * Tasks (TZ 3 "homiy vazifalari", 5.1, 6.5): join a Telegram channel (checked by the bot with
 * `getChatMember`) or follow an Instagram page (cannot be checked). XP is granted once per task and
 * person, only to Telegram-verified people, and taken back when a re-check finds they left the channel.
 * The platform's own `required` Telegram task is the channel gate before creating own content.
 */
@Injectable()
export class TasksService implements OnModuleInit {
  private readonly logger = new Logger(TasksService.name);
  private cache: { at: number; tasks: ActiveTask[] } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly xp: XpService,
    private readonly campaigns: CampaignsService,
    private readonly merges: UserMergeService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit(): void {
    this.merges.register({
      name: 'task_completions',
      merge: async (tx, from, to) => {
        const mine = await tx.taskCompletion.findMany({ where: { userId: from } });
        let moved = 0;
        for (const row of mine) {
          const exists = await tx.taskCompletion.findUnique({
            where: { taskId_userId: { taskId: row.taskId, userId: to } },
          });
          if (exists) {
            await tx.taskCompletion.delete({ where: { id: row.id } });
          } else {
            await tx.taskCompletion.update({ where: { id: row.id }, data: { userId: to } });
            moved++;
          }
        }
        return { moved };
      },
    });
  }

  /** Drops this instance's copy of the active tasks (after an admin change). */
  invalidate(): void {
    this.cache = null;
  }

  /** Tasks running now: active, inside their dates, and inside their campaign when one is linked. */
  async active(now = new Date()): Promise<ActiveTask[]> {
    if (this.cache && now.getTime() - this.cache.at < TASKS_CACHE_MS) return this.cache.tasks;
    const rows = await this.prisma.sponsorTask.findMany({
      where: {
        active: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          {
            OR: [
              { campaignId: null },
              { campaign: { status: 'active', startsAt: { lte: now }, endsAt: { gt: now } } },
            ],
          },
        ],
      },
      orderBy: [{ required: 'desc' }, { sort: 'asc' }, { createdAt: 'asc' }],
      include: { sponsor: { select: { name: true } } },
    });
    const tasks = rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      sponsorId: r.sponsorId,
      sponsorName: r.sponsor?.name ?? null,
      campaignId: r.campaignId,
      channel: r.channel,
      url: r.url,
      titles: (r.titles ?? {}) as Record<string, string>,
      xp: r.xp,
      required: r.required,
    }));
    this.cache = { at: now.getTime(), tasks };
    return tasks;
  }

  /** The mandatory channels (the platform's own required Telegram tasks), at most two. */
  async requiredChannels(now = new Date()): Promise<ActiveTask[]> {
    return (await this.active(now))
      .filter((t) => t.required && t.kind === 'telegram_channel' && t.channel)
      .slice(0, MAX_GATE_CHANNELS);
  }

  /** The task list a person sees, with their progress. */
  async list(userId: string): Promise<{
    telegramVerified: boolean;
    tasks: TaskView[];
    xpLeft: number;
  }> {
    const [user, tasks] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { isTelegramVerified: true } }),
      this.active(),
    ]);
    const rows = tasks.length
      ? await this.prisma.taskCompletion.findMany({
          where: { userId, taskId: { in: tasks.map((t) => t.id) } },
          select: { taskId: true, state: true },
        })
      : [];
    const stateOf = new Map(rows.map((r) => [r.taskId, r.state]));
    const views = tasks.map((t) => ({
      id: t.id,
      kind: t.kind,
      sponsor: t.sponsorName,
      titles: t.titles,
      url: t.url,
      xp: t.xp,
      required: t.required,
      status: viewStatus(stateOf.get(t.id)),
    }));
    return {
      telegramVerified: Boolean(user?.isTelegramVerified),
      tasks: views,
      xpLeft: views
        .filter((v) => v.status === 'todo' || v.status === 'opened')
        .reduce((n, v) => n + v.xp, 0),
    };
  }

  private async findActive(taskId: string): Promise<ActiveTask> {
    const task = (await this.active()).find((t) => t.id === taskId);
    if (!task) throw new NotFoundException({ code: 'TASK_NOT_FOUND', message: 'No such task' });
    return task;
  }

  private async telegramIdOf(userId: string): Promise<bigint> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isTelegramVerified: true, telegramIdentity: { select: { telegramId: true } } },
    });
    const telegramId = user?.telegramIdentity?.telegramId;
    // Rewards go only to Telegram-verified people (TZ 3.1: a guest gets no sponsor task reward).
    if (!user?.isTelegramVerified || !telegramId) {
      throw new ForbiddenException({
        code: 'TELEGRAM_REQUIRED',
        message: 'Connect Telegram to do tasks',
      });
    }
    return telegramId;
  }

  /** The person opened the task's link. For Instagram this starts the task; Telegram needs no record. */
  async open(userId: string, taskId: string): Promise<{ status: TaskView['status'] }> {
    const task = await this.findActive(taskId);
    await this.telegramIdOf(userId);
    if (task.kind !== 'instagram') return { status: 'todo' };
    const row = await this.prisma.taskCompletion.upsert({
      where: { taskId_userId: { taskId, userId } },
      create: { taskId, userId, state: 'opened', openedAt: new Date() },
      update: {},
    });
    return { status: viewStatus(row.state) };
  }

  /** The "Check" / "Done" button. */
  async complete(userId: string, taskId: string, now = new Date()): Promise<CompleteResult> {
    const task = await this.findActive(taskId);
    const telegramId = await this.telegramIdOf(userId);
    const existing = await this.prisma.taskCompletion.findUnique({
      where: { taskId_userId: { taskId, userId } },
    });

    if (task.kind === 'instagram') {
      if (existing && existing.state !== 'opened')
        return { status: viewStatus(existing.state), xpGranted: 0 };
      if (!existing?.openedAt) {
        throw new ConflictException({ code: 'TASK_NOT_OPENED', message: 'Open the page first' });
      }
      if (now.getTime() - existing.openedAt.getTime() < INSTAGRAM_MIN_OPEN_MS) {
        throw new ConflictException({ code: 'TASK_TOO_SOON', message: 'Open the page first' });
      }
      const xpGranted = await this.pass(task, userId, 'done', now);
      return { status: 'done', xpGranted };
    }

    if (existing?.state === 'verified') return { status: 'done', xpGranted: 0 };
    const verdict = await this.membership(
      task.channel!,
      telegramId,
      `task:chk:${task.id}:${userId}`,
    );
    if (verdict === 'member') {
      const xpGranted = await this.pass(task, userId, 'verified', now);
      return { status: 'done', xpGranted };
    }
    if (verdict === 'unknown') {
      // Only the gate lets a person through on a failed check (fail-open, TZ 5.1); XP waits.
      let state = existing?.state;
      if (task.required && !existing) {
        await this.pass(task, userId, 'skipped', now);
        state = 'skipped';
      }
      return { status: viewStatus(state), xpGranted: 0, checkFailed: true };
    }
    if (
      !existing &&
      (await this.redis.get(`gate:join:${normalizeChannel(task.channel!)}:${telegramId}`))
    ) {
      await this.pass(task, userId, 'join_requested', now);
      return { status: 'pending', xpGranted: 0 };
    }
    return { status: viewStatus(existing?.state), xpGranted: 0 };
  }

  /**
   * Moves the row to a passed state; `verified` and `done` also grant the task's XP once in the same
   * transaction (the journal key makes a repeat, even after a revoke, grant nothing).
   */
  private async pass(
    task: ActiveTask,
    userId: string,
    state: 'verified' | 'done' | 'join_requested' | 'skipped',
    now: Date,
  ): Promise<number> {
    const rewarded = state === 'verified' || state === 'done';
    const granted = await this.prisma.$transaction(async (tx) => {
      const row = await tx.taskCompletion.upsert({
        where: { taskId_userId: { taskId: task.id, userId } },
        create: { taskId: task.id, userId, state, passedAt: now },
        update: { state },
      });
      if (!row.passedAt || (row.revokedAt && row.xp > 0)) {
        // Back after leaving: the XP was taken back and is never granted again.
        await tx.taskCompletion.update({
          where: { id: row.id },
          data: { passedAt: row.passedAt ?? now, ...(row.revokedAt ? { xp: 0 } : {}) },
        });
      }
      if (!rewarded || task.xp <= 0) return 0;
      return this.grantXp(tx, task.id, task.xp, userId, row.id);
    });
    if (rewarded) await this.finishWhenFull(task.id);
    return granted;
  }

  private async grantXp(
    tx: Prisma.TransactionClient,
    taskId: string,
    amount: number,
    userId: string,
    rowId: string,
  ): Promise<number> {
    const r = await this.xp.grant(tx, {
      userId,
      amount,
      reason: 'sponsor_task',
      sourceType: TASK_XP_SOURCE,
      sourceId: taskId,
      idempotencyKey: `task:${taskId}:${userId}`,
    });
    if (!r.granted) return 0;
    await tx.taskCompletion.update({ where: { id: rowId }, data: { xp: amount } });
    return amount;
  }

  /** A re-check saw membership for a row that was waiting (join request or failed check). */
  async upgrade(rowId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.taskCompletion.findUniqueOrThrow({
        where: { id: rowId },
        include: { task: { select: { xp: true } } },
      });
      if (row.state !== 'join_requested' && row.state !== 'skipped') return;
      await tx.taskCompletion.update({ where: { id: rowId }, data: { state: 'verified' } });
      if (row.task.xp > 0) await this.grantXp(tx, row.taskId, row.task.xp, row.userId, row.id);
    });
  }

  /** A re-check found the person left: the XP goes back (a minus row in the journal), once. */
  async revoke(rowId: string, now: Date): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await tx.taskCompletion.findUniqueOrThrow({ where: { id: rowId } });
      if (row.state !== 'verified') return;
      await tx.taskCompletion.update({
        where: { id: rowId },
        data: { state: 'revoked', revokedAt: now },
      });
      if (row.xp > 0) {
        await this.xp.grant(tx, {
          userId: row.userId,
          amount: -row.xp,
          reason: 'sponsor_task_revoke',
          sourceType: TASK_XP_SOURCE,
          sourceId: row.taskId,
          idempotencyKey: `task:${row.taskId}:${row.userId}:revoke`,
        });
      }
    });
  }

  /** One `getChatMember` call, cached for 30 minutes; Telegram errors map to `unknown`. */
  async membership(channel: string, telegramId: bigint, cacheKey?: string): Promise<MemberCheck> {
    if (cacheKey) {
      const cached = await this.redis.get(cacheKey);
      if (cached === 'member' || cached === 'not_member') return cached;
    }
    let result: MemberCheck;
    try {
      const member = await this.bots.bot.api.getChatMember(channel, Number(telegramId));
      result =
        MEMBER_STATUSES.has(member.status) ||
        (member.status === 'restricted' && 'is_member' in member && member.is_member)
          ? 'member'
          : 'not_member';
    } catch (error) {
      // "user not found" is an answer; everything else (network, 429, bot not admin) is our problem.
      const description = error instanceof GrammyError ? error.description : String(error);
      this.logger.warn(`getChatMember(${channel}) failed: ${description}`);
      return /user not found|participant_id_invalid/i.test(description) ? 'not_member' : 'unknown';
    }
    if (cacheKey && result === 'member')
      await this.redis.set(cacheKey, result, 'EX', CHECK_CACHE_SEC);
    return result;
  }

  /** A closed channel: Telegram tells the bot about the join request, which counts as passed (TZ 5.1). */
  async recordJoinRequest(channelUsername: string, telegramId: number): Promise<void> {
    const channel = normalizeChannel(`@${channelUsername}`);
    await this.redis.set(`gate:join:${channel}:${telegramId}`, '1', 'EX', 7 * 86_400);
  }

  /** The limit is reached: the task switches itself off and its campaign finishes (TZ 5.1). */
  private async finishWhenFull(taskId: string): Promise<void> {
    const task = await this.prisma.sponsorTask.findUnique({
      where: { id: taskId },
      select: { maxCompletions: true, campaignId: true, active: true },
    });
    if (!task?.active || !task.maxCompletions) return;
    const count = await this.prisma.taskCompletion.count({
      where: { taskId, state: { in: COUNTED } },
    });
    if (count < task.maxCompletions) return;
    await this.prisma.sponsorTask.update({ where: { id: taskId }, data: { active: false } });
    this.invalidate();
    if (task.campaignId) {
      await this.campaigns
        .transition(task.campaignId, 'finish', { type: 'system' }, { note: 'task limit reached' })
        .catch(() => undefined);
    }
  }

  /** Called when a person creates own content: they did not abandon after the gate. */
  async markCreated(userId: string): Promise<void> {
    await this.prisma.taskCompletion.updateMany({
      where: { userId, createdContentAt: null, task: { required: true } },
      data: { createdContentAt: new Date() },
    });
  }

  /** Aggregates of a set of tasks (never personal data, TZ 5.3). */
  async stats(taskIds: string[]) {
    if (taskIds.length === 0) return new Map<string, TaskStats>();
    const rows = await this.prisma.$queryRaw<
      {
        task_id: string;
        opened: bigint;
        passed: bigint;
        verified: bigint;
        join_requested: bigint;
        skipped: bigint;
        revoked: bigint;
        stayed24: bigint;
        left24: bigint;
        stayed7: bigint;
        left7: bigint;
        created: bigint;
        xp: bigint;
      }[]
    >`
      SELECT task_id,
        COUNT(*) FILTER (WHERE state = 'opened') AS opened,
        COUNT(*) FILTER (WHERE state IN ('verified', 'done', 'join_requested', 'revoked')) AS passed,
        COUNT(*) FILTER (WHERE state IN ('verified', 'done')) AS verified,
        COUNT(*) FILTER (WHERE state = 'join_requested') AS join_requested,
        COUNT(*) FILTER (WHERE state = 'skipped') AS skipped,
        COUNT(*) FILTER (WHERE state = 'revoked') AS revoked,
        COUNT(*) FILTER (WHERE still_in_24h = true) AS stayed24,
        COUNT(*) FILTER (WHERE still_in_24h = false) AS left24,
        COUNT(*) FILTER (WHERE still_in_7d = true) AS stayed7,
        COUNT(*) FILTER (WHERE still_in_7d = false) AS left7,
        COUNT(*) FILTER (WHERE created_content_at IS NOT NULL) AS created,
        COALESCE(SUM(xp) FILTER (WHERE state <> 'revoked'), 0) AS xp
      FROM task_completions WHERE task_id = ANY(${taskIds}::uuid[])
      GROUP BY task_id`;
    return new Map(
      rows.map((r) => [
        r.task_id,
        {
          opened: Number(r.opened),
          passed: Number(r.passed),
          verified: Number(r.verified),
          joinRequested: Number(r.join_requested),
          skipped: Number(r.skipped),
          revoked: Number(r.revoked),
          after24h: { stayed: Number(r.stayed24), left: Number(r.left24) },
          after7d: { stayed: Number(r.stayed7), left: Number(r.left7) },
          netSubscribers: Number(r.stayed7),
          createdContent: Number(r.created),
          xpGranted: Number(r.xp),
        },
      ]),
    );
  }

  /**
   * A campaign's subscriber report (TZ 5.1): its channel tasks plus any rows from the old campaign gate.
   * Billable are people still subscribed after 7 days ("net subscribers").
   */
  async campaignReport(campaignId: string) {
    const tasks = await this.prisma.sponsorTask.findMany({
      where: { campaignId },
      select: { id: true },
    });
    const stats = [...(await this.stats(tasks.map((t) => t.id))).values()];
    const [legacyTotal, legacyStates, l24s, l24l, l7s, l7l, lCreated] = await Promise.all([
      this.prisma.channelSubscription.count({ where: { campaignId } }),
      this.prisma.channelSubscription.groupBy({
        by: ['state'],
        where: { campaignId },
        _count: { _all: true },
      }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn24: true } }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn24: false } }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn7d: true } }),
      this.prisma.channelSubscription.count({ where: { campaignId, stillIn7d: false } }),
      this.prisma.channelSubscription.count({
        where: { campaignId, createdContentAt: { not: null } },
      }),
    ]);
    const legacy = Object.fromEntries(legacyStates.map((r) => [r.state, r._count._all]));
    const sum = (pick: (s: TaskStats) => number) => stats.reduce((n, s) => n + pick(s), 0);
    return {
      passed: legacyTotal + sum((s) => s.passed),
      verified: (legacy.verified ?? 0) + sum((s) => s.verified),
      joinRequested: (legacy.join_requested ?? 0) + sum((s) => s.joinRequested),
      skipped: (legacy.skipped ?? 0) + sum((s) => s.skipped),
      revoked: sum((s) => s.revoked),
      after24h: {
        stayed: l24s + sum((s) => s.after24h.stayed),
        left: l24l + sum((s) => s.after24h.left),
      },
      after7d: {
        stayed: l7s + sum((s) => s.after7d.stayed),
        left: l7l + sum((s) => s.after7d.left),
      },
      netSubscribers: l7s + sum((s) => s.netSubscribers),
      createdContent: lCreated + sum((s) => s.createdContent),
    };
  }
}

export interface TaskStats {
  opened: number;
  passed: number;
  verified: number;
  joinRequested: number;
  skipped: number;
  revoked: number;
  after24h: { stayed: number; left: number };
  after7d: { stayed: number; left: number };
  netSubscribers: number;
  createdContent: number;
  xpGranted: number;
}
