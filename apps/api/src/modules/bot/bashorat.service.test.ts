import { type Redis } from 'ioredis';
import { describe, expect, it } from 'vitest';
import { BASHORAT_GROUP_POSTS_PER_MINUTE } from './bashorat';
import { BashoratService } from './bashorat.service';

function fakeRedis(fail = false) {
  const store = new Map<string, number>();
  const guard = () => {
    if (fail) throw new Error('redis down');
  };
  return {
    incr: async (k: string) => {
      guard();
      store.set(k, (store.get(k) ?? 0) + 1);
      return store.get(k)!;
    },
    expire: async () => 1,
    exists: async (k: string) => {
      guard();
      return store.has(k) ? 1 : 0;
    },
    set: async (k: string) => {
      guard();
      store.set(k, 1);
      return 'OK';
    },
  } as unknown as Redis;
}

const DAY = '2026-12-20';
const NOW = Date.parse('2026-12-20T10:00:00Z');

describe('BashoratService', () => {
  it('posts once per person per chat per day', async () => {
    const service = new BashoratService(fakeRedis());
    expect(await service.claim(-100, 7, DAY, NOW)).toBe('post');
    expect(await service.claim(-100, 7, DAY, NOW)).toBe('seen');
    expect(await service.claim(-200, 7, DAY, NOW)).toBe('post');
    expect(await service.claim(-100, 7, '2026-12-21', NOW)).toBe('post');
  });

  it('keeps a group under its per-minute budget and frees it the next minute', async () => {
    const service = new BashoratService(fakeRedis());
    for (let i = 0; i < BASHORAT_GROUP_POSTS_PER_MINUTE; i++) {
      expect(await service.claim(-100, i, DAY, NOW)).toBe('post');
    }
    expect(await service.claim(-100, 999, DAY, NOW)).toBe('busy');
    // A busy answer does not use up the person's prediction for the day.
    expect(await service.claim(-100, 999, DAY, NOW + 60_000)).toBe('post');
  });

  it('never limits private chats and lets predictions through when Redis fails', async () => {
    const service = new BashoratService(fakeRedis());
    for (let i = 0; i < 50; i++) expect(await service.allowPost(42, NOW)).toBe(true);
    const down = new BashoratService(fakeRedis(true));
    expect(await down.claim(-100, 7, DAY, NOW)).toBe('post');
  });
});
