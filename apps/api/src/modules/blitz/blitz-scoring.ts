/** Pure BLITZ rules (TZ 4.4, 7.4); the game definition only wires them to the database. */

export const BLITZ_CATEGORIES = [
  'general',
  'english',
  'cefr',
  'ielts',
  'logic',
  'russian',
  'math',
  'science',
  'uzbekistan',
] as const;
export type BlitzCategory = (typeof BLITZ_CATEGORIES)[number];
export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const;

export const BASE_POINTS = 10;
/** Extra points for a fast answer: full at 0 ms, none from `SPEED_WINDOW_MS` on. */
export const MAX_SPEED_BONUS = 10;
export const SPEED_WINDOW_MS = 5_000;
/** TZ 7.4: a human cannot read and answer a question in under 300 ms. */
export const MIN_HUMAN_ANSWER_MS = 300;
/** The server clock and the client clock may drift a little over a 60 s round. */
export const TIME_TOLERANCE_MS = 3_000;

export interface KeyEntry {
  id: string;
  correct: number;
}

export interface SubmittedAnswer {
  q: string;
  choice: number;
  /** Milliseconds the question was on screen before the answer (client measured). */
  ms: number;
}

export interface BlitzOutcome {
  score: number;
  correct: number;
  answered: number;
  flags: string[];
}

export function speedBonus(ms: number): number {
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.max(0, Math.round(MAX_SPEED_BONUS * (1 - ms / SPEED_WINDOW_MS)));
}

/**
 * Scores a round. Answers are taken in order and each question counts once; answers that
 * start after the round length are ignored. Impossible timings flag the play (no XP, no ranking).
 */
export function scoreBlitz(
  key: readonly KeyEntry[],
  submitted: unknown,
  opts: { durationMs: number; elapsedMs: number },
): BlitzOutcome {
  const flags: string[] = [];
  const answers = Array.isArray(submitted) ? (submitted as Partial<SubmittedAnswer>[]) : [];
  const answerKey = new Map(key.map((k) => [k.id, k.correct]));
  const seen = new Set<string>();
  let score = 0;
  let correct = 0;
  let answered = 0;
  let clock = 0;

  for (const a of answers) {
    if (typeof a?.q !== 'string' || !answerKey.has(a.q) || seen.has(a.q)) continue;
    const ms = typeof a.ms === 'number' && Number.isFinite(a.ms) ? Math.max(0, a.ms) : NaN;
    if (Number.isNaN(ms)) continue;
    clock += ms;
    if (clock > opts.durationMs + TIME_TOLERANCE_MS) break;
    seen.add(a.q);
    answered += 1;
    if (ms < MIN_HUMAN_ANSWER_MS && !flags.includes('too_fast')) flags.push('too_fast');
    if (a.choice === answerKey.get(a.q)) {
      correct += 1;
      score += BASE_POINTS + speedBonus(ms);
    }
  }
  // The client cannot have spent more time answering than the round has lasted on the server.
  if (clock > opts.elapsedMs + TIME_TOLERANCE_MS) flags.push('time_mismatch');
  return { score, correct, answered, flags };
}
