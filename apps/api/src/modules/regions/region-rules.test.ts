import { describe, expect, it } from 'vitest';
import { capRemaining, rankRegions, seasonEnd, seasonOf } from './region-rules';

describe('seasons', () => {
  it('is the calendar month and ends on the first of the next', () => {
    expect(seasonOf('2026-12-08')).toBe('2026-12');
    expect(seasonEnd('2026-11')).toBe('2026-12-01');
    expect(seasonEnd('2026-12')).toBe('2027-01-01');
  });
});

describe('rankRegions', () => {
  it('lists all 15 regions, most points first, ties in the fixed order', () => {
    const ranked = rankRegions([
      { region: 'SA', points: 50, players: 3 },
      { region: 'TK', points: 80, players: 9 },
      { region: 'BU', points: 50, players: 1 },
    ]);
    expect(ranked).toHaveLength(15);
    expect(ranked.slice(0, 3).map((r) => r.region)).toEqual(['TK', 'BU', 'SA']);
    expect(ranked[14]).toMatchObject({ points: 0, players: 0 });
    expect(ranked[0]!.rank).toBe(1);
  });
});

describe('capRemaining', () => {
  it('never goes negative', () => {
    expect(capRemaining(200, 150)).toBe(50);
    expect(capRemaining(200, 250)).toBe(0);
  });
});
