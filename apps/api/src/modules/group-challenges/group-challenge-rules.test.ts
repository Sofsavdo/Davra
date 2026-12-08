import { describe, expect, it } from 'vitest';
import { parseChallengeArgs, rank, renderCard } from './group-challenge-rules';

describe('group challenge rules', () => {
  it('parses the command arguments', () => {
    expect(parseChallengeArgs('')).toEqual({ game: 'blitz', hours: 24 });
    expect(parseChallengeArgs('words')).toEqual({ game: 'word_top', hours: 24 });
    expect(parseChallengeArgs('blitz 48')).toEqual({ game: 'blitz', hours: 48 });
    expect(parseChallengeArgs('48 words')).toEqual({ game: 'word_top', hours: 48 });
    expect(parseChallengeArgs('0')).toBeNull();
    expect(parseChallengeArgs('999')).toBeNull();
    expect(parseChallengeArgs('poker')).toBeNull();
  });

  it('ranks by score, ties by who finished first', () => {
    const at = (s: number) => new Date(2026, 11, 8, 10, 0, s);
    const out = rank([
      { userId: 'a', name: 'A', score: 5, at: at(5) },
      { userId: 'b', name: 'B', score: 9, at: at(9) },
      { userId: 'c', name: 'C', score: 5, at: at(1) },
    ]);
    expect(out.map((e) => e.userId)).toEqual(['b', 'c', 'a']);
  });

  it('renders at most ten rows as plain text', () => {
    const top = Array.from({ length: 12 }, (_, i) => ({ name: `P${i}`, score: 100 - i }));
    const text = renderCard('en', {
      game: 'blitz',
      endsAt: new Date('2026-12-09T10:00:00Z'),
      players: 12,
      top,
    });
    expect(text).toContain('10. P9 — 91');
    expect(text).not.toContain('11.');
    expect(text).toContain('15:00');
  });
});
