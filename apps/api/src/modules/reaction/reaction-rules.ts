import { randomInt } from 'node:crypto';

export const REACTION_TRIALS = 5;
export const MIN_DELAY_MS = 1_200;
export const MAX_DELAY_MS = 4_000;
/** Faster than this is not human (TZ 4.7, 7.4). */
export const HUMAN_LIMIT_MS = 80;
/** A reaction slower than this counts as a miss. */
export const MAX_REACTION_MS = 2_000;
/** A press before the signal is charged this much. */
export const FALSE_START_MS = 1_000;

export function dealDelays(): number[] {
  return Array.from(
    { length: REACTION_TRIALS },
    () => MIN_DELAY_MS + randomInt(MAX_DELAY_MS - MIN_DELAY_MS + 1),
  );
}

export interface ReactionOutcome {
  score: number;
  avgMs: number;
  bestMs: number | null;
  falseStarts: number;
  flags: string[];
}

/**
 * Score = 1000 - average ms (higher is better). `times` holds one value per trial: milliseconds
 * from the signal, or null for a false start. Anything malformed scores 0 and is flagged.
 */
export function scoreReaction(
  delays: readonly number[],
  times: unknown,
  elapsedMs: number,
): ReactionOutcome {
  const flags: string[] = [];
  const bad: ReactionOutcome = {
    score: 0,
    avgMs: MAX_REACTION_MS,
    bestMs: null,
    falseStarts: 0,
    flags: ['bad_submission'],
  };
  if (!Array.isArray(times) || times.length !== delays.length) return bad;
  const charged: number[] = [];
  const real: number[] = [];
  let falseStarts = 0;
  for (const raw of times) {
    if (raw === null) {
      falseStarts += 1;
      charged.push(FALSE_START_MS);
      continue;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return bad;
    const ms = Math.min(Math.round(raw), MAX_REACTION_MS);
    if (ms < HUMAN_LIMIT_MS) flags.push('too_fast');
    real.push(ms);
    charged.push(ms);
  }
  // The round cannot end before every signal was shown and answered.
  const waited = delays.reduce((a, b) => a + b, 0) + real.reduce((a, b) => a + b, 0);
  if (elapsedMs < waited - 400) flags.push('timing');
  const avgMs = Math.round(charged.reduce((a, b) => a + b, 0) / charged.length);
  return {
    score: Math.max(0, 1000 - avgMs),
    avgMs,
    bestMs: real.length ? Math.min(...real) : null,
    falseStarts,
    flags: [...new Set(flags)],
  };
}
