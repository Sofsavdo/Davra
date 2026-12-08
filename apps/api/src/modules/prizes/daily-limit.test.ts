import { describe, expect, it } from 'vitest';
import { computeDailyLimit } from './daily-limit';

const base = { activePlayers: 1000, k: 0.02, remaining: 300, daysLeft: 10, min: 0, max: 50 };

describe('computeDailyLimit (TZ 6.6)', () => {
  it('takes the smallest of players × k, stock per day and the maximum', () => {
    expect(computeDailyLimit(base)).toBe(20); // 1000 × 0.02
    expect(computeDailyLimit({ ...base, activePlayers: 100_000 })).toBe(30); // 300 / 10
    expect(computeDailyLimit({ ...base, activePlayers: 100_000, remaining: 5000 })).toBe(50); // max
  });
  it('raises to the minimum but never above the stock', () => {
    expect(computeDailyLimit({ ...base, activePlayers: 10, min: 5 })).toBe(5);
    expect(computeDailyLimit({ ...base, activePlayers: 10, min: 5, remaining: 3 })).toBe(3);
  });
  it('is zero when the stock is empty and treats the last day as one day', () => {
    expect(computeDailyLimit({ ...base, remaining: 0 })).toBe(0);
    expect(computeDailyLimit({ ...base, daysLeft: 0, activePlayers: 100_000, remaining: 7 })).toBe(
      7,
    );
  });
  it('is independent per prize type (different k, min and max)', () => {
    const starter = computeDailyLimit({ ...base, k: 0.05, max: 200 });
    const vip = computeDailyLimit({ ...base, k: 0.002, max: 5 });
    expect(starter).toBeGreaterThan(vip);
  });
});
