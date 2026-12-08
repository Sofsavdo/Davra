import { describe, expect, it } from 'vitest';
import {
  canPlay,
  duelState,
  playState,
  winnerOf,
  type DuelFacts,
  type PlayView,
} from './duel-rules';

const now = new Date('2026-12-08T10:00:00Z');
const later = new Date('2026-12-15T10:00:00Z');
const play = (
  userId: string,
  state: PlayView['state'],
  score = 0,
  suspicious = false,
): PlayView => ({
  userId,
  state,
  score,
  suspicious,
});
const duel = (plays: PlayView[], over: Partial<DuelFacts> = {}): DuelFacts => ({
  creatorId: 'a',
  inviteeId: null,
  expiresAt: later,
  plays,
  ...over,
});

describe('duel rules (TZ 2.1, 4.4)', () => {
  it('classifies a play from its session', () => {
    const open = { status: 'started', expiresAt: later };
    expect(playState(null, now)).toBe('playing');
    expect(playState(open, now)).toBe('playing');
    expect(playState({ status: 'started', expiresAt: now }, new Date(now.getTime() + 1))).toBe(
      'abandoned',
    );
    expect(playState({ status: 'completed', expiresAt: now }, later)).toBe('done');
  });

  it('walks through the states of a duel', () => {
    expect(duelState(duel([]), 'a', now)).toBe('waiting_for_creator');
    expect(duelState(duel([play('a', 'playing')]), 'b', now)).toBe('waiting_for_creator');
    expect(duelState(duel([play('a', 'done', 5)]), 'b', now)).toBe('open');
    expect(duelState(duel([play('a', 'done', 5), play('b', 'playing')]), 'a', now)).toBe(
      'in_progress',
    );
    expect(duelState(duel([play('a', 'done', 5), play('b', 'done', 7)]), 'a', now)).toBe(
      'finished',
    );
    expect(duelState(duel([play('a', 'done', 5), play('b', 'done', 7)]), 'c', now)).toBe('taken');
    expect(duelState(duel([play('a', 'done', 5)]), 'b', new Date(later.getTime() + 1))).toBe(
      'expired',
    );
    expect(duelState(duel([play('a', 'abandoned')]), 'b', now)).toBe('expired');
  });

  it('lets the creator play first, then one opponent, respecting an invitation', () => {
    expect(canPlay(duel([]), 'a', now)).toBe(true);
    expect(canPlay(duel([]), 'b', now)).toBe(false);
    const open = duel([play('a', 'done', 5)]);
    expect(canPlay(open, 'b', now)).toBe(true);
    expect(canPlay(open, 'a', now)).toBe(false);
    expect(canPlay(open, undefined, now)).toBe(false);
    const invited = duel([play('a', 'done', 5)], { inviteeId: 'b' });
    expect(canPlay(invited, 'b', now)).toBe(true);
    expect(canPlay(invited, 'c', now)).toBe(false);
    expect(canPlay(duel([play('a', 'done'), play('b', 'playing')]), 'c', now)).toBe(false);
  });

  it('picks a winner only from fair, finished plays', () => {
    expect(winnerOf(duel([play('a', 'done', 9), play('b', 'done', 4)]))).toBe('creator');
    expect(winnerOf(duel([play('a', 'done', 4), play('b', 'done', 9)]))).toBe('opponent');
    expect(winnerOf(duel([play('a', 'done', 4), play('b', 'done', 4)]))).toBe('draw');
    expect(winnerOf(duel([play('a', 'done', 4), play('b', 'playing')]))).toBeNull();
    expect(winnerOf(duel([play('a', 'done', 4), play('b', 'abandoned')]))).toBe('creator');
    expect(winnerOf(duel([play('a', 'done', 99, true), play('b', 'done', 4)]))).toBe('void');
    expect(winnerOf(duel([play('a', 'abandoned'), play('b', 'abandoned')]))).toBe('void');
  });
});
