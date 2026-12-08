import { randomInt } from 'node:crypto';

export const MEMORY_PAIRS = 8;
export const MEMORY_ROUND_SEC = 120;
/** Fewer milliseconds than this per flip is not a human finger (TZ 7.4). */
export const MIN_FLIP_MS = 250;

/** A shuffled deck: each symbol id 0..pairs-1 appears twice. */
export function dealDeck(pairs = MEMORY_PAIRS): number[] {
  const deck = Array.from({ length: pairs * 2 }, (_, i) => i % pairs);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

export interface MemoryOutcome {
  score: number;
  matched: number;
  errors: number;
  complete: boolean;
  flags: string[];
}

/**
 * Replays the client's flips (two cards per turn) against the server's deck.
 * Score = 1000 - 5 per second - 25 per wrong turn, only for a finished board (TZ 4.7).
 */
export function scoreMemory(
  deck: readonly number[],
  flips: unknown,
  elapsedMs: number,
): MemoryOutcome {
  const bad: MemoryOutcome = {
    score: 0,
    matched: 0,
    errors: 0,
    complete: false,
    flags: ['bad_submission'],
  };
  if (!Array.isArray(flips) || flips.length % 2 !== 0 || flips.length > deck.length * 6) return bad;
  const open = new Set<number>();
  let errors = 0;
  for (let i = 0; i < flips.length; i += 2) {
    const a = flips[i];
    const b = flips[i + 1];
    if (!Number.isInteger(a) || !Number.isInteger(b)) return bad;
    if (a === b || a < 0 || b < 0 || a >= deck.length || b >= deck.length) return bad;
    if (open.has(a) || open.has(b)) return bad;
    if (deck[a] === deck[b]) {
      open.add(a);
      open.add(b);
    } else {
      errors += 1;
    }
  }
  const complete = open.size === deck.length;
  const flags: string[] = [];
  if (flips.length * MIN_FLIP_MS > elapsedMs) flags.push('too_fast');
  const seconds = Math.floor(elapsedMs / 1000);
  return {
    score: complete ? Math.max(0, 1000 - seconds * 5 - errors * 25) : 0,
    matched: open.size / 2,
    errors,
    complete,
    flags,
  };
}
