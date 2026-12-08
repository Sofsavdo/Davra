/** Pure SO'Z TOP rules (TZ 4.4): word normalization, letter budgets and points. */

export const MIN_WORD_LENGTH = 3;
export const SEED_BONUS = 50;
/** Apostrophes and modifier marks that Uzbek Latin writes after o and g; dropped for comparison. */
const MARKS = /[‘’ʻʼ`´']/g;

/** Lowercase, canonical form with the apostrophe marks removed (o‘ -> o). */
export function normalizeWord(raw: string): string {
  return raw.normalize('NFC').toLowerCase().replace(MARKS, '').trim();
}

export function letterCounts(word: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const ch of word) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  return counts;
}

/** True when `word` can be written with the given letters, each letter used at most as often as offered. */
export function buildable(word: string, letters: Map<string, number>): boolean {
  const need = letterCounts(word);
  for (const [ch, n] of need) if ((letters.get(ch) ?? 0) < n) return false;
  return true;
}

/** 3 letters = 10, 4 = 20, ... : longer words are worth more than several short ones. */
export function wordPoints(word: string): number {
  return Math.max(0, word.length - 2) * 10;
}

export interface LettersOutcome {
  score: number;
  accepted: string[];
  rejected: number;
  usedSeed: boolean;
}

/**
 * Scores a letters round against the server-side list of buildable dictionary words.
 * Each word counts once; unknown or unbuildable words are ignored, never punished.
 */
export function scoreLetters(
  valid: readonly string[],
  seed: string,
  submitted: unknown,
): LettersOutcome {
  const known = new Set(valid);
  const raw = Array.isArray(submitted) ? submitted.slice(0, 300) : [];
  const accepted: string[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  for (const item of raw) {
    const word = typeof item === 'string' ? normalizeWord(item) : '';
    if (word.length < MIN_WORD_LENGTH || seen.has(word) || !known.has(word)) {
      rejected += 1;
      continue;
    }
    seen.add(word);
    accepted.push(word);
  }
  const usedSeed = seen.has(seed);
  const score = accepted.reduce((sum, w) => sum + wordPoints(w), 0) + (usedSeed ? SEED_BONUS : 0);
  return { score, accepted, rejected, usedSeed };
}
