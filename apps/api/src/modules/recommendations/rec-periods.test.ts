import { describe, expect, it } from 'vitest';
import { closedPeriodKeys, periodKeyOf, periodRange } from './rec-periods';

describe('recommendation periods (Tashkent time)', () => {
  it('uses the local day, not the UTC day', () => {
    // 2026-12-08 20:30 UTC is already 2026-12-09 01:30 in Tashkent.
    expect(periodKeyOf('day', new Date('2026-12-08T20:30:00Z'))).toBe('2026-12-09');
    expect(periodKeyOf('day', new Date('2026-12-08T18:59:00Z'))).toBe('2026-12-08');
  });

  it('week starts on Monday (2026-12-07 is a Monday)', () => {
    expect(periodKeyOf('week', new Date('2026-12-08T10:00:00Z'))).toBe('2026-12-07');
    expect(periodKeyOf('week', new Date('2026-12-13T10:00:00Z'))).toBe('2026-12-07');
    // Sunday 20:00 UTC is Monday 01:00 local: already the next week.
    expect(periodKeyOf('week', new Date('2026-12-13T20:00:00Z'))).toBe('2026-12-14');
  });

  it('ranges are half-open and start at local midnight', () => {
    const day = periodRange('day', '2026-12-08');
    expect(day.start.toISOString()).toBe('2026-12-07T19:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-12-08T19:00:00.000Z');
    const week = periodRange('week', '2026-12-07');
    expect(week.end.getTime() - week.start.getTime()).toBe(7 * 86_400_000);
  });

  it('lists only finished periods, oldest first', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(closedPeriodKeys('day', now, 3)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07']);
    expect(closedPeriodKeys('week', now, 2)).toEqual(['2026-11-23', '2026-11-30']);
  });
});
