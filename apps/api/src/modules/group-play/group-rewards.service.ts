import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { type BotLocale, botText } from '../bot/bot.messages';
import { BotService } from '../bot/bot.service';
import { PrizeAwardService } from '../prizes/prize-award.service';
import { SettingsService } from '../settings/settings.service';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Plays count toward the reward for this long after the bot joins. */
export const GROUP_ADD_WINDOW_DAYS = 7;
const PLAYERS_TTL_SEC = 15 * 24 * 60 * 60;
const ADDER_TTL_SEC = 30 * 24 * 60 * 60;
const SOURCE = 'group_add';

export const GROUP_REWARDS_JOB = 'group-rewards';

const keys = {
  players: (chatId: number) => `gp:players:${chatId}`,
  adder: (chatId: number) => `gp:adder:${chatId}`,
  done: (chatId: number) => `gp:rewarded:${chatId}`,
};

export interface RewardRun {
  checked: number;
  awarded: number;
  held: number;
}

/**
 * "Add Davra to your group" reward (Q121). Whoever first adds the bot to a group gets the prize set
 * in `group_add.prize` (a Sellzen voucher, never money) once the group comes alive: enough members,
 * and enough other people played the quiz or took a prediction there within 7 days. The usual prize
 * pipeline does the rest: anti-fraud, staff review for new accounts, stock, the winner's bot message.
 */
@Injectable()
export class GroupRewardsService {
  private readonly logger = new Logger(GroupRewardsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly settings: SettingsService,
    private readonly awards: PrizeAwardService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** A person played in a group (answered a quiz question or got a prediction there). */
  async notePlayer(chatId: number, telegramId: number): Promise<void> {
    if (chatId > 0) return;
    try {
      await this.redis.sadd(keys.players(chatId), String(telegramId));
      await this.redis.expire(keys.players(chatId), PLAYERS_TTL_SEC);
    } catch (error) {
      this.logger.warn(`player not noted: ${String(error)}`);
    }
  }

  /** The bot joined a group: the first person who added it is the one who can earn the reward. */
  async noteAdder(chatId: number, telegramId: number, now = new Date()): Promise<void> {
    await this.redis.set(
      keys.adder(chatId),
      `${telegramId}:${now.getTime()}`,
      'EX',
      ADDER_TTL_SEC,
      'NX',
    );
  }

  /** The private note to the adder, or null while no prize is set. */
  async hint(locale: BotLocale, title: string): Promise<string | null> {
    const prizeId = await this.settings.get('group_add.prize');
    if (!prizeId) return null;
    const prize = await this.prisma.prize.findFirst({
      where: { id: prizeId, active: true },
      select: { name: true },
    });
    if (!prize) return null;
    return botText(locale, 'groupAddRewardHint', {
      title,
      players: await this.settings.get('group_add.min_players'),
      days: GROUP_ADD_WINDOW_DAYS,
      prize: prize.name,
    });
  }

  /** Worker job: awards adders whose group came alive inside the window. */
  async run(now = new Date()): Promise<RewardRun> {
    const result: RewardRun = { checked: 0, awarded: 0, held: 0 };
    const prizeId = await this.settings.get('group_add.prize');
    if (!prizeId) return result;
    const [minMembers, minPlayers, maxPerMonth] = await Promise.all([
      this.settings.get('group_add.min_members'),
      this.settings.get('group_add.min_players'),
      this.settings.get('group_add.max_per_month'),
    ]);
    // Only groups that are new to the bot: removing and re-adding it does not earn a second prize.
    const chats = await this.prisma.botChat.findMany({
      where: {
        type: { in: ['group', 'supergroup'] },
        status: { in: ['member', 'administrator'] },
        createdAt: { gte: new Date(now.getTime() - (GROUP_ADD_WINDOW_DAYS + 1) * DAY_MS) },
      },
      select: { chatId: true, addedBy: true, createdAt: true },
    });
    for (const chat of chats) {
      const chatId = Number(chat.chatId);
      if ((await this.redis.exists(keys.done(chatId))) > 0) continue;
      const stored = await this.redis.get(keys.adder(chatId));
      const [adderRaw, atRaw] = (stored ?? '').split(':');
      const adder = adderRaw ? Number(adderRaw) : chat.addedBy ? Number(chat.addedBy) : null;
      const addedAt = atRaw ? Number(atRaw) : chat.createdAt.getTime();
      if (!adder || now.getTime() - addedAt > GROUP_ADD_WINDOW_DAYS * DAY_MS) continue;
      result.checked++;

      const players = await this.redis.smembers(keys.players(chatId));
      if (players.filter((p) => p !== String(adder)).length < minPlayers) continue;
      let members = 0;
      try {
        members = await this.bots.bot.api.getChatMemberCount(chatId);
      } catch (error) {
        this.logger.warn(`member count for ${chatId} failed: ${String(error)}`);
        continue;
      }
      if (members < minMembers) continue;

      const identity = await this.prisma.telegramIdentity.findUnique({
        where: { telegramId: BigInt(adder) },
        select: { userId: true },
      });
      // No Davra profile yet: the group stays a candidate until the window ends.
      if (!identity) continue;
      const since = new Date(now.getTime() - 30 * DAY_MS);
      const [given, waiting] = await Promise.all([
        this.prisma.voucher.count({
          where: { userId: identity.userId, source: SOURCE, createdAt: { gte: since } },
        }),
        this.prisma.prizeReview.count({
          where: { userId: identity.userId, source: SOURCE, status: 'pending' },
        }),
      ]);
      if (given + waiting >= maxPerMonth) continue;

      try {
        const award = await this.awards.award({
          prizeId,
          userId: identity.userId,
          idempotencyKey: `${SOURCE}:${chatId}`,
          source: SOURCE,
        });
        if ('pending' in award) result.held++;
        else result.awarded++;
        await this.redis.set(keys.done(chatId), '1', 'EX', ADDER_TTL_SEC);
      } catch (error) {
        // Not eligible, out of stock, limits: logged; the next run tries again while the window lasts.
        this.logger.warn(`group-add prize for ${chatId} not given: ${String(error)}`);
      }
    }
    return result;
  }
}
