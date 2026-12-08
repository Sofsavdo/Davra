import { describe, expect, it } from 'vitest';
import {
  daysLeft,
  isPromoted,
  nextTier,
  promotionSlots,
  rank,
  weekEndOf,
  weekStartOf,
} from './league-rules';

describe('weeks', () => {
  it('starts on Monday', () => {
    expect(weekStartOf('2026-12-07')).toBe('2026-12-07');
    expect(weekStartOf('2026-12-13')).toBe('2026-12-07');
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14');
    expect(weekEndOf('2026-12-07')).toBe('2026-12-14');
    expect(daysLeft('2026-12-07', '2026-12-13')).toBe(1);
  });
});

describe('ranking and promotion', () => {
  const t = (n: number) => new Date(2026, 11, 7, 10, n);
  it('orders by XP, then who joined first', () => {
    const ranked = rank([
      { userId: 'c', xp: 10, joinedAt: t(3) },
      { userId: 'a', xp: 50, joinedAt: t(2) },
      { userId: 'b', xp: 10, joinedAt: t(1) },
    ]);
    expect(ranked.map((r) => [r.userId, r.rank])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 3],
    ]);
  });
  it('sends the top 5 of a full group up, fewer of a small one, and nobody without XP', () => {
    expect(promotionSlots(30)).toBe(5);
    expect(promotionSlots(6)).toBe(3);
    expect(promotionSlots(2)).toBe(1);
    expect(promotionSlots(1)).toBe(0);
    expect(isPromoted(5, 10, 30)).toBe(true);
    expect(isPromoted(6, 10, 30)).toBe(false);
    expect(isPromoted(1, 0, 30)).toBe(false);
  });
  it('caps the tier', () => {
    expect(nextTier(3, true)).toBe(4);
    expect(nextTier(10, true)).toBe(10);
    expect(nextTier(3, false)).toBe(3);
  });
});
