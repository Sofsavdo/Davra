import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { GATE_PASSED, TasksService } from '../tasks/tasks.service';

export interface GateChannel {
  taskId: string;
  /** `@username` or a `-100…` id. */
  channel: string;
  /** The link to open (an invite link for a closed channel). */
  url: string;
  titles: Record<string, string>;
  xp: number;
  passed: boolean;
}

/**
 * Channel gate (TZ 5.1, owner decision 2026-12-09): only the platform's own Telegram channel can be
 * mandatory, set by the admin as a required task. It is shown only to Telegram users, only before they
 * create their own content, never before playing or reading a friend's content. No required channel, or
 * any technical failure, lets the person through.
 */
@Injectable()
export class GateService {
  private readonly logger = new Logger(GateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
  ) {}

  /** What the Mini App must show before "create". Never throws: a failure means "no gate". */
  async status(userId: string): Promise<{ required: boolean; channels: GateChannel[] }> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { isTelegramVerified: true },
      });
      if (!user?.isTelegramVerified) return { required: false, channels: [] };
      const gates = await this.tasks.requiredChannels();
      if (gates.length === 0) return { required: false, channels: [] };
      const passed = await this.prisma.taskCompletion.findMany({
        where: { userId, taskId: { in: gates.map((g) => g.id) }, state: { in: GATE_PASSED } },
        select: { taskId: true },
      });
      const done = new Set(passed.map((p) => p.taskId));
      const channels = gates.map((g) => ({
        taskId: g.id,
        channel: g.channel!,
        url: g.url,
        titles: g.titles,
        xp: g.xp,
        passed: done.has(g.id),
      }));
      return { required: channels.some((c) => !c.passed), channels };
    } catch (error) {
      this.logger.warn(`gate status failed, letting the user through: ${String(error)}`);
      return { required: false, channels: [] };
    }
  }

  /** Server-side enforcement before an own quiz is created; only for the Mini App surface. */
  async assertPassed(userId: string, surface: string | undefined): Promise<void> {
    if (surface !== 'miniapp') return;
    const state = await this.status(userId);
    if (state.required) {
      throw new ForbiddenException({
        code: 'GATE_REQUIRED',
        message: 'Join the channel first',
        details: { channels: state.channels.filter((c) => !c.passed).map((c) => c.channel) },
      });
    }
  }

  /** The "Check" button. Returns whether this channel is now passed; a failure lets the person through. */
  async check(userId: string, taskId: string): Promise<{ passed: boolean }> {
    const gate = (await this.tasks.requiredChannels()).find((g) => g.id === taskId);
    // Not a mandatory channel any more: nothing to enforce.
    if (!gate) return { passed: true };
    try {
      const result = await this.tasks.complete(userId, taskId);
      return { passed: result.status === 'done' || result.status === 'pending' };
    } catch (error) {
      this.logger.warn(`gate check failed, letting the user through: ${String(error)}`);
      return { passed: true };
    }
  }

  async markCreated(userId: string): Promise<void> {
    await this.tasks.markCreated(userId);
  }

  async recordJoinRequest(channelUsername: string, telegramId: number): Promise<void> {
    await this.tasks.recordJoinRequest(channelUsername, telegramId);
  }

  /** The sponsor report of a campaign (TZ 5.1): passed, stayed after 24 h and 7 days. */
  report(campaignId: string) {
    return this.tasks.campaignReport(campaignId);
  }
}
