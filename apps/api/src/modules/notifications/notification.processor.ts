import { Inject, Injectable, Logger } from '@nestjs/common';
import { GrammyError, InlineKeyboard } from 'grammy';
import { type Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { botLocale } from '../bot/bot.messages';
import { BotService } from '../bot/bot.service';
import { localDayStart } from './notification-policy';
import { type RenderedMessage, renderNotification } from './notification-render';
import { canMessage } from './notifications.service';

/** What the worker should do with the job after one processing attempt. */
export type Outcome =
  | { status: 'sent' }
  | { status: 'skipped' | 'failed'; reason: string }
  /** Try again later: `global` pauses the whole queue (Telegram flood wait, TZ 9.2). */
  | { status: 'retry'; delayMs: number; global: boolean };

/** Telegram allows about one message per second to the same chat (TZ 9.2). */
export const PER_CHAT_INTERVAL_MS = 1000;

/**
 * Delivers queued notifications through the bot. 403 marks the user "bot unreachable" and removes
 * their pending messages (TZ 3.3); 429 honours `retry_after` (TZ 9.2).
 */
@Injectable()
export class NotificationProcessor {
  private readonly logger = new Logger(NotificationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async processSend(id: string): Promise<Outcome> {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    if (!row || row.status !== 'pending') return { status: 'skipped', reason: 'not_pending' };
    const target = await this.target(row.userId);
    if (!target) return this.finish([id], { status: 'skipped', reason: 'bot_unreachable' });

    const message = renderNotification(
      row.kind,
      row.payload as Record<string, unknown>,
      target.locale,
      this.bots.links,
    );
    if (!message) return this.finish([id], { status: 'failed', reason: 'unknown_kind' });

    await this.prisma.notification.update({ where: { id }, data: { attempts: { increment: 1 } } });
    return this.deliver(row.userId, target.chatId, message, [id]);
  }

  /** One message for everything batched today above the cap (TZ 4.1: "then a digest"). */
  async processDigest(userId: string, kind: string, day: string): Promise<Outcome> {
    const dayStart = localDayStart(new Date(`${day}T12:00:00+05:00`));
    const batched = await this.prisma.notification.findMany({
      where: { userId, kind, status: 'batched', createdAt: { gte: dayStart } },
      select: { id: true },
    });
    if (batched.length === 0) return { status: 'skipped', reason: 'empty_digest' };
    const ids = batched.map((b) => b.id);
    const target = await this.target(userId);
    if (!target) return this.finish(ids, { status: 'skipped', reason: 'bot_unreachable' });
    const message = renderNotification(
      'quiz_digest',
      { count: batched.length },
      target.locale,
      this.bots.links,
    );
    return this.deliver(userId, target.chatId, message!, ids);
  }

  private async target(
    userId: string,
  ): Promise<{ chatId: number; locale: ReturnType<typeof botLocale> } | null> {
    const identity = await this.prisma.telegramIdentity.findUnique({
      where: { userId },
      select: {
        telegramId: true,
        botStartedAt: true,
        writeAccessAt: true,
        botBlockedAt: true,
        user: { select: { lang: true, status: true } },
      },
    });
    if (!identity || !canMessage(identity) || identity.user.status !== 'active') return null;
    return { chatId: Number(identity.telegramId), locale: botLocale(identity.user.lang) };
  }

  private async deliver(
    userId: string,
    chatId: number,
    message: RenderedMessage,
    ids: string[],
  ): Promise<Outcome> {
    const slot = await this.redis.set(`tg:chat:${chatId}`, '1', 'PX', PER_CHAT_INTERVAL_MS, 'NX');
    if (slot !== 'OK') return { status: 'retry', delayMs: PER_CHAT_INTERVAL_MS, global: false };

    try {
      const markup = message.button
        ? { reply_markup: new InlineKeyboard().webApp(message.button.text, message.button.url) }
        : {};
      if (message.photo) {
        try {
          await this.bots.bot.api.sendPhoto(chatId, message.photo, {
            caption: message.text,
            ...markup,
          });
          return this.finish(ids, { status: 'sent' });
        } catch (error) {
          // Flood and blocked-chat errors are handled below; a bad picture falls back to text.
          if (error instanceof GrammyError && [403, 429].includes(error.error_code)) throw error;
          this.logger.warn(`notification photo failed, sending text: ${String(error)}`);
        }
      }
      await this.bots.bot.api.sendMessage(chatId, message.text, {
        ...markup,
        link_preview_options: { is_disabled: true },
      });
    } catch (error) {
      if (error instanceof GrammyError && error.error_code === 429) {
        const seconds = error.parameters.retry_after ?? 1;
        this.logger.warn(`Telegram flood wait ${seconds}s`);
        return { status: 'retry', delayMs: seconds * 1000, global: true };
      }
      if (error instanceof GrammyError && error.error_code === 403) {
        await this.markUnreachable(userId);
        return this.finish(ids, { status: 'failed', reason: 'bot_unreachable' });
      }
      throw error; // network or 5xx: BullMQ retries with backoff
    }
    return this.finish(ids, { status: 'sent' });
  }

  private async markUnreachable(userId: string): Promise<void> {
    await this.prisma.telegramIdentity.update({
      where: { userId },
      data: { botBlockedAt: new Date() },
    });
    await this.prisma.notification.updateMany({
      where: { userId, status: { in: ['pending', 'batched'] } },
      data: { status: 'skipped', reason: 'bot_unreachable' },
    });
  }

  private async finish(
    ids: string[],
    outcome: Exclude<Outcome, { status: 'retry' }>,
  ): Promise<Outcome> {
    await this.prisma.notification.updateMany({
      where: { id: { in: ids } },
      data:
        outcome.status === 'sent'
          ? { status: 'sent', sentAt: new Date(), reason: null }
          : { status: outcome.status, reason: outcome.reason },
    });
    return outcome;
  }
}
