import { Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module';

/** A person counts as online while their last heartbeat is younger than this. */
export const ONLINE_WINDOW_MS = 90_000;
/** A gap longer than this starts a new visit, so "time in app" restarts. */
const VISIT_TTL_SEC = 150;
/** The place breakdown reads at most this many visits; beyond it the numbers are a sample. */
const PLACE_SAMPLE = 2000;

const ZSET = 'presence:z';
const key = (userId: string) => `presence:u:${userId}`;

export interface PresenceVisit {
  userId: string;
  place: string;
  platform: string;
  since: number;
  seen: number;
}

/**
 * Who is in the app right now (admin live view). Kept only in Redis and only for a few minutes:
 * a sorted set of user ids by last heartbeat, plus one short-lived hash per visit.
 */
@Injectable()
export class PresenceService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async beat(userId: string, place: string, platform: string, now = Date.now()): Promise<void> {
    const k = key(userId);
    await this.redis
      .multi()
      .hsetnx(k, 'since', String(now))
      .hset(k, { place, platform, seen: String(now) })
      .expire(k, VISIT_TTL_SEC)
      .zadd(ZSET, now, userId)
      .exec();
  }

  async snapshot(now = Date.now()): Promise<{ online: number; visits: PresenceVisit[] }> {
    const cutoff = now - ONLINE_WINDOW_MS;
    await this.redis.zremrangebyscore(ZSET, '-inf', `(${cutoff - 60_000}`);
    const online = await this.redis.zcount(ZSET, cutoff, '+inf');
    if (online === 0) return { online, visits: [] };
    const ids = await this.redis.zrevrangebyscore(ZSET, '+inf', cutoff, 'LIMIT', 0, PLACE_SAMPLE);
    const pipe = this.redis.pipeline();
    for (const id of ids) pipe.hgetall(key(id));
    const rows = (await pipe.exec()) ?? [];
    const visits: PresenceVisit[] = [];
    rows.forEach(([err, raw], i) => {
      const h = raw as Record<string, string> | null;
      if (err || !h || !h.since) return;
      visits.push({
        userId: ids[i]!,
        place: h.place ?? 'other',
        platform: h.platform ?? 'web',
        since: Number(h.since),
        seen: Number(h.seen ?? h.since),
      });
    });
    return { online, visits };
  }
}
