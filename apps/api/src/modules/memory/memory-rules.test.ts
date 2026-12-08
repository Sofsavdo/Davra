import { describe, expect, it } from 'vitest';
import { dealDeck, scoreMemory } from './memory-rules';

const deck = [0, 1, 0, 1, 2, 3, 2, 3];

describe('memory rules (TZ 4.7)', () => {
  it('deals every symbol twice', () => {
    const d = dealDeck();
    expect(d).toHaveLength(16);
    for (let s = 0; s < 8; s += 1) expect(d.filter((x) => x === s)).toHaveLength(2);
  });
  it('scores a finished board by time and wrong turns', () => {
    const out = scoreMemory(deck, [0, 1, 0, 2, 1, 3, 4, 6, 5, 7], 30_000);
    expect(out).toMatchObject({ complete: true, errors: 1, matched: 4, score: 1000 - 150 - 25 });
    expect(out.flags).toEqual([]);
  });
  it('gives nothing for an unfinished board', () => {
    expect(scoreMemory(deck, [0, 2], 10_000)).toMatchObject({
      complete: false,
      score: 0,
      matched: 1,
    });
  });
  it('rejects replays that break the rules and flags instant boards', () => {
    expect(scoreMemory(deck, [0, 0], 5_000).flags).toContain('bad_submission');
    expect(scoreMemory(deck, [0, 2, 0, 2], 5_000).flags).toContain('bad_submission');
    expect(scoreMemory(deck, [0, 2, 1, 3, 4, 6, 5, 7], 500).flags).toContain('too_fast');
  });
});
