import { describe, expect, it } from 'vitest';
import {
  buildable,
  letterCounts,
  normalizeWord,
  scoreLetters,
  SEED_BONUS,
  wordPoints,
} from './word-top-rules';

describe("SO'Z TOP rules (TZ 4.4)", () => {
  it('normalizes case, Unicode form and Uzbek apostrophes', () => {
    expect(normalizeWord('  YO‘L ')).toBe('yol');
    expect(normalizeWord("o'zbek")).toBe('ozbek');
    expect(normalizeWord('Гʼоры')).toBe('горы');
  });

  it('respects how many times a letter is offered', () => {
    const letters = letterCounts('garden');
    expect(buildable('read', letters)).toBe(true);
    expect(buildable('grand', letters)).toBe(true);
    expect(buildable('eagle', letters)).toBe(false);
    expect(buildable('dad', letters)).toBe(false);
  });

  it('pays more for longer words', () => {
    expect(wordPoints('red')).toBe(10);
    expect(wordPoints('read')).toBe(20);
    expect(wordPoints('garden')).toBe(40);
    expect(wordPoints('ab')).toBe(0);
  });

  it('counts each valid word once, ignores junk and adds the seed bonus', () => {
    const out = scoreLetters(['garden', 'read', 'red', 'dear'], 'garden', [
      'READ',
      'read',
      'red',
      'xyz',
      'ab',
      42,
      'garden',
    ]);
    expect(out.accepted).toEqual(['read', 'red', 'garden']);
    expect(out.rejected).toBe(4);
    expect(out.usedSeed).toBe(true);
    expect(out.score).toBe(20 + 10 + 40 + SEED_BONUS);
    expect(scoreLetters(['read'], 'garden', 'nope').score).toBe(0);
  });
});
