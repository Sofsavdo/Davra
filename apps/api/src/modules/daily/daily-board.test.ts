import { describe, expect, it } from 'vitest';
import { packScore, rankIn, unpackTotal } from './daily.service';

// Board order: score descending, then the earlier first finish.
const board = {
  scores: Int32Array.from([30, 20, 20, 20, 10]),
  times: Float64Array.from([5, 1, 2, 3, 4]),
};

describe('daily board rank', () => {
  it('counts only the people ahead: higher score, or the same score finished earlier', () => {
    expect(rankIn(board, 40, 0)).toBe(1);
    expect(rankIn(board, 30, 5)).toBe(1); // the viewer's own row is not ahead of itself
    expect(rankIn(board, 20, 2)).toBe(3);
    expect(rankIn(board, 20, 9)).toBe(5);
    expect(rankIn(board, 15, 0)).toBe(5);
    expect(rankIn(board, 1, 0)).toBe(6);
  });

  it('ranks against an empty board (snapshot taken before anyone finished)', () => {
    expect(rankIn({ scores: new Int32Array(), times: new Float64Array() }, 7, 1)).toBe(1);
  });
});

describe('daily board packing', () => {
  const start = Date.UTC(2026, 11, 9);
  const at = (sec: number) => start + sec * 1000;

  it('orders by total first, then by the earlier first finish', () => {
    const a = packScore(30, at(500), start);
    const b = packScore(30, at(100), start);
    const c = packScore(31, at(80_000), start);
    expect(c).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(a);
    expect(unpackTotal(a)).toBe(30);
    expect(unpackTotal(c)).toBe(31);
  });

  it('keeps totals exact for large scores and clamps odd finish times', () => {
    const big = packScore(5_000_000, at(1), start);
    expect(unpackTotal(big)).toBe(5_000_000);
    expect(unpackTotal(packScore(7, start - 5_000, start))).toBe(7);
    expect(unpackTotal(packScore(7, at(10 ** 9), start))).toBe(7);
  });
});
