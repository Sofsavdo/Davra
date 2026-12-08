import { describe, expect, it } from 'vitest';
import { isRoomCode, newRoomCode, phaseOf, roundOver } from './room-rules';

const t = (s: number) => new Date(Date.UTC(2026, 11, 8, 10, 0, s));

describe('room rules', () => {
  it('makes readable codes', () => {
    for (let i = 0; i < 50; i++) expect(isRoomCode(newRoomCode())).toBe(true);
    expect(isRoomCode('ABCDE0')).toBe(false);
  });

  it('derives the countdown from the start time', () => {
    expect(phaseOf({ state: 'lobby', startsAt: null }, t(0))).toBe('lobby');
    expect(phaseOf({ state: 'running', startsAt: t(5) }, t(0))).toBe('countdown');
    expect(phaseOf({ state: 'running', startsAt: t(5) }, t(6))).toBe('playing');
    expect(phaseOf({ state: 'closed', startsAt: t(5) }, t(6))).toBe('closed');
  });

  it('ends the round when everybody present is done, left, or the grace passed', () => {
    const room = { startsAt: t(0) };
    const running = { status: 'started', expiresAt: t(90) };
    const done = { status: 'completed', expiresAt: t(90) };
    expect(
      roundOver(
        room,
        [
          { left: false, session: done },
          { left: false, session: running },
        ],
        t(30),
      ),
    ).toBe(false);
    expect(
      roundOver(
        room,
        [
          { left: false, session: done },
          { left: true, session: running },
        ],
        t(30),
      ),
    ).toBe(true);
    expect(roundOver(room, [{ left: false, session: null }], t(30))).toBe(false);
    expect(roundOver(room, [{ left: false, session: running }], t(100))).toBe(true);
    expect(roundOver(room, [{ left: false, session: null }], t(301))).toBe(true);
  });
});
