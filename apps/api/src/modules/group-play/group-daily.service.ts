import { Inject, Injectable, Logger } from '@nestjs/common';
import { GrammyError, InlineKeyboard } from 'grammy';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { BASHORAT_LAST_DAY, tashkentDay } from '../bot/bashorat';
import { type BotLocale, botLocale, botText } from '../bot/bot.messages';
import { BotService } from '../bot/bot.service';
import { QUIZ_QUESTIONS } from './group-quiz';
import { chatGone, withRetryAfter } from './telegram-retry';

/** ~14 messages a second, well under Telegram's 30/s for one bot. */
const SEND_GAP_MS = 70;
const SENT_TTL_SEC = 36 * 60 * 60;
/** The bot may delete its own messages for 48 hours; yesterday's post is always inside that. */
const LAST_TTL_SEC = 3 * 24 * 60 * 60;

export const GROUP_DAILY_JOB = 'group-daily';

const keys = {
  off: (chatId: number) => `group-daily:off:${chatId}`,
  sent: (chatId: number, day: string) => `group-daily:sent:${chatId}:${day}`,
  last: (chatId: number) => `group-daily:last:${chatId}`,
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * One post a day in every group the bot is in (Q120), with buttons only, because members cannot
 * be expected to type commands: start the quiz, get a 2027 prediction. Yesterday's post is
 * deleted so the bot never piles up messages; any group admin can switch the post off.
 */
@Injectable()
export class GroupDailyService {
  private readonly logger = new Logger(GroupDailyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  keyboard(locale: BotLocale, day: string): InlineKeyboard {
    const keyboard = new InlineKeyboard().text(botText(locale, 'quizButton'), 'gq:start').row();
    if (day <= BASHORAT_LAST_DAY) {
      keyboard.text(botText(locale, 'bashoratButton'), 'bs:get').row();
    }
    return keyboard.text(botText(locale, 'groupDailyOffButton'), 'gd:off');
  }

  text(locale: BotLocale, day: string): string {
    const key = day <= BASHORAT_LAST_DAY ? 'groupDaily' : 'groupDailyNoBashorat';
    return botText(locale, key, { total: QUIZ_QUESTIONS });
  }

  async run(
    now = new Date(),
    gapMs = SEND_GAP_MS,
  ): Promise<{ sent: number; skipped: number; gone: number }> {
    const day = tashkentDay(now);
    const chats = await this.prisma.botChat.findMany({
      where: { type: { in: ['group', 'supergroup'] }, status: { in: ['member', 'administrator'] } },
      select: { chatId: true, addedBy: true },
      orderBy: { createdAt: 'asc' },
    });
    // The group's language is the one of whoever added the bot; Uzbek when unknown.
    const adders = chats.map((c) => c.addedBy).filter((id): id is bigint => id !== null);
    const identities = await this.prisma.telegramIdentity.findMany({
      where: { telegramId: { in: adders } },
      select: { telegramId: true, user: { select: { lang: true } } },
    });
    const langOf = new Map(identities.map((i) => [i.telegramId, i.user.lang]));

    let sent = 0;
    let skipped = 0;
    let gone = 0;
    for (const chat of chats) {
      const chatId = Number(chat.chatId);
      if ((await this.redis.exists(keys.off(chatId))) > 0) {
        skipped++;
        continue;
      }
      // A second run on the same day (redeploy, retry) does not post twice.
      const fresh = await this.redis.set(keys.sent(chatId, day), '1', 'EX', SENT_TTL_SEC, 'NX');
      if (!fresh) {
        skipped++;
        continue;
      }
      const locale = botLocale(chat.addedBy === null ? null : langOf.get(chat.addedBy));
      try {
        const previous = await this.redis.get(keys.last(chatId));
        if (previous) {
          await this.bots.bot.api.deleteMessage(chatId, Number(previous)).catch(() => undefined);
        }
        const message = await withRetryAfter(() =>
          this.bots.bot.api.sendMessage(chatId, this.text(locale, day), {
            reply_markup: this.keyboard(locale, day),
          }),
        );
        await this.redis.set(keys.last(chatId), String(message.message_id), 'EX', LAST_TTL_SEC);
        sent++;
      } catch (error) {
        if (chatGone(error)) {
          gone++;
          const kicked = error instanceof GrammyError && /kicked/i.test(error.description);
          await this.prisma.botChat.update({
            where: { chatId: chat.chatId },
            data: { status: kicked ? 'kicked' : 'left' },
          });
        } else {
          this.logger.warn(`daily post to ${chatId} failed: ${String(error)}`);
        }
      }
      if (gapMs > 0) await sleep(gapMs);
    }
    this.logger.log(`group daily: ${sent} sent, ${skipped} skipped, ${gone} gone`);
    return { sent, skipped, gone };
  }

  async setOff(chatId: number, off: boolean): Promise<void> {
    if (off) await this.redis.set(keys.off(chatId), '1');
    else await this.redis.del(keys.off(chatId));
  }
}
