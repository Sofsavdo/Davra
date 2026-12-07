import { describe, expect, it } from 'vitest';
import {
  decide,
  digestDelayMs,
  localDayKey,
  localDayStart,
  policyFor,
  QUEUE_PRIORITY,
} from './notification-policy';

describe('notification policy (TZ 9.2, 4.1)', () => {
  it('orders priorities security > prize > service > ads', () => {
    expect(QUEUE_PRIORITY.security).toBeLessThan(QUEUE_PRIORITY.prize);
    expect(QUEUE_PRIORITY.prize).toBeLessThan(QUEUE_PRIORITY.service);
    expect(QUEUE_PRIORITY.service).toBeLessThan(QUEUE_PRIORITY.ads);
  });

  it('sends 5 answer notifications a day, then batches into a digest', () => {
    const policy = policyFor('quiz_answer');
    expect([0, 4].map((n) => decide(policy, n))).toEqual(['send', 'send']);
    expect(decide(policy, 5)).toBe('digest');
  });

  it('caps other service messages at 2 a day', () => {
    const policy = policyFor('streak_burning');
    expect([0, 1, 2].map((n) => decide(policy, n))).toEqual(['send', 'send', 'skip']);
  });

  it('uses the Tashkent day (UTC+5)', () => {
    // 2026-12-07 19:30 UTC is already 2026-12-08 00:30 in Tashkent.
    const late = new Date('2026-12-07T19:30:00Z');
    expect(localDayKey(late)).toBe('2026-12-08');
    expect(localDayStart(late).toISOString()).toBe('2026-12-07T19:00:00.000Z');
    expect(localDayKey(new Date('2026-12-07T18:59:00Z'))).toBe('2026-12-07');
  });

  it('schedules the digest for 20:00 local, or soon after if that has passed', () => {
    // 10:00 local → 10 hours until 20:00.
    expect(digestDelayMs(new Date('2026-12-07T05:00:00Z'))).toBe(10 * 3600_000);
    // 22:00 local → minimum delay.
    expect(digestDelayMs(new Date('2026-12-07T17:00:00Z'))).toBe(15 * 60_000);
  });
});
