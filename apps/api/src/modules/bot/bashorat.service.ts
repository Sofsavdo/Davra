import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module';
import { BASHORAT_GROUP_POSTS_PER_MINUTE } from './bashorat';

/** Kept a little past a day so the Tashkent day boundary never reopens it early. */
const SEEN_TTL_SEC = 36 * 60 * 60;

export type BashoratClaim = 'post' | 'seen' | 'busy';

/**
 * Redis bookkeeping for `/bashorat`: one posted prediction per person per chat per day, and a
 * per-group budget under Telegram's 20 messages/min (CLAUDE.md). A Redis failure lets the
 * prediction through: it is a light game, and Telegram's own 429 is still honoured by grammY.
 */
@Injectable()
export class BashoratService {
  private readonly logger = new Logger(BashoratService.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Whether this chat may get one more bot message this minute (private chats always may). */
  async allowPost(chatId: number, nowMs: number): Promise<boolean> {
    if (chatId > 0) return true;
    try {
      const key = `bashorat:rate:${chatId}:${Math.floor(nowMs / 60_000)}`;
      const count = await this.redis.incr(key);
      if (count === 1) await this.redis.expire(key, 90);
      return count <= BASHORAT_GROUP_POSTS_PER_MINUTE;
    } catch (error) {
      this.logger.warn(`bashorat rate check failed: ${String(error)}`);
      return true;
    }
  }

  /**
   * `post`: first prediction today in this chat, now marked as given. `seen`: already given today.
   * `busy`: the group used its message budget for this minute; nothing is marked.
   */
  async claim(
    chatId: number,
    telegramId: number,
    day: string,
    nowMs: number,
  ): Promise<BashoratClaim> {
    const seenKey = `bashorat:seen:${chatId}:${telegramId}:${day}`;
    try {
      if ((await this.redis.exists(seenKey)) > 0) return 'seen';
    } catch (error) {
      this.logger.warn(`bashorat seen check failed: ${String(error)}`);
    }
    if (!(await this.allowPost(chatId, nowMs))) return 'busy';
    try {
      await this.redis.set(seenKey, '1', 'EX', SEEN_TTL_SEC);
    } catch (error) {
      this.logger.warn(`bashorat mark failed: ${String(error)}`);
    }
    return 'post';
  }
}
