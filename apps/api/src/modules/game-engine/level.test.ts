import { describe, expect, it } from 'vitest';
import { levelFor, xpForLevel } from './level';

describe('level curve', () => {
  it('starts at level 1 and each level costs one more step than the last', () => {
    expect(levelFor(0, 100)).toBe(1);
    expect(levelFor(99, 100)).toBe(1);
    expect(levelFor(100, 100)).toBe(2);
    expect(levelFor(299, 100)).toBe(2);
    expect(levelFor(300, 100)).toBe(3);
    expect(levelFor(600, 100)).toBe(4);
  });
  it('is the inverse of xpForLevel at every boundary', () => {
    for (let level = 1; level <= 60; level += 1) {
      const start = xpForLevel(level, 50);
      expect(levelFor(start, 50)).toBe(level);
      if (start > 0) expect(levelFor(start - 1, 50)).toBe(level - 1);
    }
  });
  it('never goes below level 1', () => {
    expect(levelFor(-5, 100)).toBe(1);
  });
});
