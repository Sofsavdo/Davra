import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GrammyError, InlineKeyboard } from 'grammy';
import { type Redis } from 'ioredis';
import { type EnvVars } from '../../config/env';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { botLocale, botText } from '../bot/bot.messages';
import { BotService } from '../bot/bot.service';
import { SettingsService } from '../settings/settings.service';
import { AUDIENCE_FROM, audienceWhere, type Segment, WEEKLY_CAP_DAYS } from './segment';

/** Telegram's free broadcast limit is about 30 msg/s; above it the paid mode charges 0.1 Star each. */
export const FREE_LIMIT_PER_SEC = 30;
export const STARS_PER_PAID_MESSAGE = 0.1;
const FLOOD_KEY = 'bc:flood';
const PAID_CHUNK = 100;
/** A delivery stuck in `sending` this long was interrupted by a crash; it is never re-sent. */
const STALE_SENDING_MS = 10 * 60_000;

export interface LocalizedContent {
  text: string;
  buttonText?: string;
  buttonUrl?: string;
}
export type BroadcastContent = { uz: LocalizedContent } & Partial<
  Record<'ru' | 'en', LocalizedContent>
>;

interface Claimed {
  id: string;
  user_id: string;
  telegram_id: bigint;
  lang: string;
  ads_opt_out: boolean | null;
  capped: boolean;
}

/**
 * Builds audiences and pushes broadcasts out at the allowed speed (TZ 5.2, 9.2). Safe for the worker:
 * it needs no admin session. A tick (`pump`) runs once a second and sends at most one second of traffic.
 */
@Injectable()
export class BroadcastEngineService {
  private readonly logger = new Logger(BroadcastEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly settings: SettingsService,
    private readonly config: ConfigService<EnvVars, true>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** How many people would get it now (the preview before sending). */
  async audienceCount(segment: Segment, excludeBroadcastId?: string): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ n: bigint }[]>(
      Prisma.sql`SELECT count(*) AS n ${AUDIENCE_FROM} WHERE ${audienceWhere(segment, excludeBroadcastId)}`,
    );
    return Number(rows[0]?.n ?? 0);
  }

  /** Writes one queued row per eligible user in a single statement (works for millions of rows). */
  async buildAudience(broadcastId: string, segment: Segment): Promise<number> {
    return this.prisma.$executeRaw(
      Prisma.sql`INSERT INTO broadcast_deliveries (id, broadcast_id, user_id, status, created_at)
        SELECT gen_random_uuid(), ${broadcastId}::uuid, u.id, 'queued', now()
        ${AUDIENCE_FROM} WHERE ${audienceWhere(segment, broadcastId)}
        ON CONFLICT (broadcast_id, user_id) DO NOTHING`,
    );
  }

  /** Starts due broadcasts and sends one second of traffic for the oldest running one. */
  async pump(now = new Date()): Promise<{ sent: number }> {
    await this.startDue(now);
    await this.failStale(now);
    if (await this.redis.get(FLOOD_KEY)) return { sent: 0 };

    const running = await this.prisma.broadcast.findFirst({
      where: { status: 'sending' },
      orderBy: { startedAt: 'asc' },
    });
    if (!running) return { sent: 0 };

    const paidMode = running.paid && (await this.settings.get('broadcast.paid_mode')) === 1;
    const rate = paidMode
      ? await this.settings.get('broadcast.paid_rate_per_sec')
      : this.config.get('TELEGRAM_SEND_RATE_PER_SEC', { infer: true });

    const batch = await this.claim(running.id, rate);
    if (batch.length === 0) {
      await this.finishIfDone(running.id, now);
      return { sent: 0 };
    }

    const content = running.content as unknown as BroadcastContent;
    let sent = 0;
    let floodSeconds = 0;
    const size = paidMode ? PAID_CHUNK : batch.length;
    for (let i = 0; i < batch.length && !floodSeconds; i += size) {
      const chunk = batch.slice(i, i + size);
      const results = await Promise.all(
        chunk.map((row) => this.deliver(running.id, running.imageUrl, content, row)),
      );
      for (const r of results) {
        if (r === 'sent') sent += 1;
        else if (typeof r === 'number') floodSeconds = Math.max(floodSeconds, r);
      }
    }
    if (floodSeconds) await this.redis.set(FLOOD_KEY, '1', 'EX', floodSeconds);
    if (paidMode && sent > FREE_LIMIT_PER_SEC) {
      await this.prisma.broadcast.update({
        where: { id: running.id },
        data: { paidOverflow: { increment: sent - FREE_LIMIT_PER_SEC } },
      });
    }
    if (batch.length < rate) await this.finishIfDone(running.id, now);
    return { sent };
  }

  private async startDue(now: Date): Promise<void> {
    const due = await this.prisma.broadcast.findMany({
      where: { status: 'scheduled', scheduledAt: { lte: now } },
      orderBy: { scheduledAt: 'asc' },
    });
    for (const b of due) {
      // The status flip is the lock: only one worker moves it out of "scheduled".
      const moved = await this.prisma.broadcast.updateMany({
        where: { id: b.id, status: 'scheduled' },
        data: { status: 'sending', startedAt: now },
      });
      if (moved.count === 0) continue;
      const n = await this.buildAudience(b.id, b.segment as Segment);
      this.logger.log(`broadcast ${b.id} started for ${n} users`);
    }
  }

  private async failStale(now: Date): Promise<void> {
    // Rows claimed by a crashed worker: at-most-once delivery, so they are failed, not retried.
    await this.prisma.$executeRaw(
      Prisma.sql`UPDATE broadcast_deliveries SET status = 'failed', reason = 'interrupted'
        WHERE status = 'sending' AND sent_at < ${new Date(now.getTime() - STALE_SENDING_MS)}`,
    );
  }

  /** Claims up to `limit` queued rows with `SKIP LOCKED` and marks them `sending` (at-most-once). */
  private async claim(broadcastId: string, limit: number): Promise<Claimed[]> {
    return this.prisma.$queryRaw<Claimed[]>(
      Prisma.sql`WITH picked AS (
          SELECT id FROM broadcast_deliveries
          WHERE broadcast_id = ${broadcastId}::uuid AND status = 'queued'
          ORDER BY created_at, id LIMIT ${limit} FOR UPDATE SKIP LOCKED
        ), marked AS (
          UPDATE broadcast_deliveries d SET status = 'sending', sent_at = now()
          FROM picked WHERE d.id = picked.id RETURNING d.id, d.user_id
        )
        SELECT m.id, m.user_id, t.telegram_id, u.lang, s.ads_opt_out,
          EXISTS (
            SELECT 1 FROM broadcast_deliveries o
            WHERE o.user_id = m.user_id AND o.status = 'sent' AND o.broadcast_id <> ${broadcastId}::uuid
              AND o.sent_at > now() - make_interval(days => ${WEEKLY_CAP_DAYS})
          ) AS capped
        FROM marked m
        JOIN users u ON u.id = m.user_id
        JOIN telegram_identities t ON t.user_id = m.user_id
        LEFT JOIN user_settings s ON s.user_id = m.user_id`,
    );
  }

  /** Returns `sent`, a final status, or the number of seconds Telegram asked us to wait. */
  private async deliver(
    broadcastId: string,
    imageUrl: string | null,
    content: BroadcastContent,
    row: Claimed,
  ): Promise<'sent' | 'done' | number> {
    // Re-check at the last moment: the user may have opted out or got another ad since queueing.
    if (row.ads_opt_out) return this.mark(row.id, 'skipped', 'opted_out');
    if (row.capped) return this.mark(row.id, 'skipped', 'weekly_cap');

    const locale = botLocale(row.lang);
    const local = content[locale] ?? content.uz;
    const kb = new InlineKeyboard();
    if (local.buttonText && local.buttonUrl) kb.url(local.buttonText, this.clickUrl(row.id)).row();
    kb.text(botText(locale, 'adsOptOutButton'), `ads:off:${row.id}`);
    const text = `${botText(locale, 'adsTag')}\n\n${local.text}`;
    const chatId = Number(row.telegram_id);
    const paid = (await this.settings.get('broadcast.paid_mode')) === 1;
    const extra = { reply_markup: kb, ...(paid ? { allow_paid_broadcast: true } : {}) } as object;

    try {
      if (imageUrl) {
        await this.bots.bot.api.sendPhoto(chatId, imageUrl, { caption: text, ...extra });
      } else {
        await this.bots.bot.api.sendMessage(chatId, text, {
          link_preview_options: { is_disabled: true },
          ...extra,
        });
      }
    } catch (error) {
      if (error instanceof GrammyError && error.error_code === 429) {
        // Put the row back and stop: retry_after is honoured for the whole bot (TZ 9.2).
        await this.prisma.broadcastDelivery.update({
          where: { id: row.id },
          data: { status: 'queued', sentAt: null },
        });
        return error.parameters.retry_after ?? 1;
      }
      if (error instanceof GrammyError && error.error_code === 403) {
        await this.prisma.telegramIdentity.updateMany({
          where: { userId: row.user_id },
          data: { botBlockedAt: new Date() },
        });
        return this.mark(row.id, 'blocked', '403');
      }
      this.logger.warn(`broadcast send failed: ${String(error)}`);
      return this.mark(row.id, 'failed', 'error');
    }
    await this.prisma.broadcastDelivery.update({
      where: { id: row.id },
      data: { status: 'sent', sentAt: new Date() },
    });
    return 'sent';
  }

  private async mark(
    id: string,
    status: 'skipped' | 'blocked' | 'failed',
    reason: string,
  ): Promise<'done'> {
    await this.prisma.broadcastDelivery.update({
      where: { id },
      data: { status, reason, sentAt: status === 'skipped' ? null : new Date() },
    });
    return 'done';
  }

  private clickUrl(deliveryId: string): string {
    const base = this.config.get('WEB_BASE_URL', { infer: true }).replace(/\/+$/, '');
    return `${base}/api/v1/r/${deliveryId}`;
  }

  private async finishIfDone(broadcastId: string, now: Date): Promise<void> {
    const left = await this.prisma.broadcastDelivery.count({
      where: { broadcastId, status: { in: ['queued', 'sending'] } },
    });
    if (left > 0) return;
    await this.prisma.broadcast.updateMany({
      where: { id: broadcastId, status: 'sending' },
      data: { status: 'finished', finishedAt: now },
    });
  }

  /** The "turn off ads" button under every message (TZ 5.2). Returns the user's language. */
  async optOut(deliveryId: string, telegramId: number): Promise<string | null> {
    const delivery = await this.prisma.broadcastDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        userId: true,
        user: { select: { lang: true, telegramIdentity: { select: { telegramId: true } } } },
      },
    });
    // The button is only valid for the person it was sent to.
    if (!delivery || Number(delivery.user.telegramIdentity?.telegramId) !== telegramId) return null;
    await this.prisma.$transaction([
      this.prisma.userSettings.upsert({
        where: { userId: delivery.userId },
        create: { userId: delivery.userId, adsOptOut: true },
        update: { adsOptOut: true },
      }),
      this.prisma.userConsent.create({
        data: { userId: delivery.userId, kind: 'ads', granted: false, version: 'bot-optout' },
      }),
      this.prisma.broadcastDelivery.update({
        where: { id: deliveryId },
        data: { optedOutAt: new Date() },
      }),
    ]);
    return delivery.user.lang;
  }

  /** Records the click and returns where to send the person (null for unknown ids). */
  async click(deliveryId: string): Promise<string | null> {
    const delivery = await this.prisma.broadcastDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        clickedAt: true,
        user: { select: { lang: true } },
        broadcast: { select: { content: true } },
      },
    });
    if (!delivery) return null;
    const content = delivery.broadcast.content as unknown as BroadcastContent;
    const url =
      (content[botLocale(delivery.user.lang)] ?? content.uz).buttonUrl ?? content.uz.buttonUrl;
    if (!url) return null;
    if (!delivery.clickedAt) {
      await this.prisma.broadcastDelivery.update({
        where: { id: deliveryId },
        data: { clickedAt: new Date() },
      });
    }
    return url;
  }

  /** Final report (TZ 5.2): queued, delivered, blocked (403), errors, clicks, opt-outs, Star cost. */
  async report(broadcastId: string) {
    const rows = await this.prisma.broadcastDelivery.groupBy({
      by: ['status'],
      where: { broadcastId },
      _count: { _all: true },
    });
    const count = (s: string) => rows.find((r) => r.status === s)?._count._all ?? 0;
    const [clicked, optedOut, broadcast] = await Promise.all([
      this.prisma.broadcastDelivery.count({ where: { broadcastId, clickedAt: { not: null } } }),
      this.prisma.broadcastDelivery.count({ where: { broadcastId, optedOutAt: { not: null } } }),
      this.prisma.broadcast.findUnique({
        where: { id: broadcastId },
        select: { paidOverflow: true },
      }),
    ]);
    const total = rows.reduce((sum, r) => sum + r._count._all, 0);
    return {
      queued: total,
      pending: count('queued') + count('sending'),
      delivered: count('sent'),
      blocked: count('blocked'),
      failed: count('failed'),
      skipped: count('skipped'),
      clicked,
      optedOut,
      starsCost: Math.round((broadcast?.paidOverflow ?? 0) * STARS_PER_PAID_MESSAGE * 10) / 10,
    };
  }
}
