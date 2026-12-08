import { describe, expect, it } from 'vitest';
import { scoreBlitz, speedBonus } from './blitz-scoring';

const key = [
  { id: 'a', correct: 0 },
  { id: 'b', correct: 1 },
  { id: 'c', correct: 2 },
];
const round = { durationMs: 60_000, elapsedMs: 60_000 };

describe('BLITZ scoring (TZ 4.4, 7.4)', () => {
  it('speed bonus falls linearly from 10 to 0 over five seconds', () => {
    expect(speedBonus(0)).toBe(10);
    expect(speedBonus(2500)).toBe(5);
    expect(speedBonus(5000)).toBe(0);
    expect(speedBonus(30_000)).toBe(0);
    expect(speedBonus(-5)).toBe(0);
  });

  it('adds 10 per correct answer plus the speed bonus; wrong answers score nothing', () => {
    const out = scoreBlitz(
      key,
      [
        { q: 'a', choice: 0, ms: 2500 },
        { q: 'b', choice: 3, ms: 1000 },
        { q: 'c', choice: 2, ms: 6000 },
      ],
      round,
    );
    expect(out).toMatchObject({ score: 15 + 10, correct: 2, answered: 3, flags: [] });
  });

  it('counts each question once and ignores unknown ids and junk', () => {
    const out = scoreBlitz(
      key,
      [
        { q: 'a', choice: 0, ms: 5000 },
        { q: 'a', choice: 0, ms: 5000 },
        { q: 'zzz', choice: 0, ms: 5000 },
        { q: 'b', choice: 1, ms: Number.NaN },
        null,
        'x',
      ],
      round,
    );
    expect(out).toMatchObject({ score: 10, correct: 1, answered: 1 });
    expect(scoreBlitz(key, 'not-an-array', round).answered).toBe(0);
  });

  it('flags an answer faster than 300 ms as too_fast', () => {
    const out = scoreBlitz(key, [{ q: 'a', choice: 0, ms: 120 }], round);
    expect(out.flags).toEqual(['too_fast']);
    expect(scoreBlitz(key, [{ q: 'a', choice: 0, ms: 300 }], round).flags).toEqual([]);
  });

  it('ignores answers after the round ends and flags time the server never saw', () => {
    const late = scoreBlitz(
      key,
      [
        { q: 'a', choice: 0, ms: 59_000 },
        { q: 'b', choice: 1, ms: 30_000 },
      ],
      round,
    );
    expect(late.answered).toBe(1);
    const lie = scoreBlitz(key, [{ q: 'a', choice: 0, ms: 50_000 }], {
      durationMs: 60_000,
      elapsedMs: 8_000,
    });
    expect(lie.flags).toContain('time_mismatch');
  });
});
