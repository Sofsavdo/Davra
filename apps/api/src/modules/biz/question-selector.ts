import { QUESTION_SECTIONS } from '@davra/shared';

export interface CandidateQuestion {
  id: string;
  section: string; // one of QUESTION_SECTIONS or 'seasonal'
}

export type Rng = () => number;

/** Share of seasonal questions in a quiz (open question Q1: 2 of 10 → 20%, at least 2). */
export const SEASONAL_SHARE = 0.2;
export const MIN_SEASONAL = 2;

export class NotEnoughQuestionsError extends Error {
  constructor(
    readonly needed: number,
    readonly available: number,
  ) {
    super(`Not enough questions: need ${needed}, have ${available}`);
  }
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Picks `count` distinct questions (TZ 4.1): ~20% from the active season (min 2) and the rest
 * spread round-robin over the 6 daily sections, so two quizzes are rarely the same.
 */
export function selectQuestions(
  count: number,
  candidates: readonly CandidateQuestion[],
  rng: Rng,
): CandidateQuestion[] {
  const seasonal = shuffle(
    candidates.filter((q) => q.section === 'seasonal'),
    rng,
  );
  const bySection = new Map<string, CandidateQuestion[]>();
  for (const section of shuffle(QUESTION_SECTIONS, rng)) {
    bySection.set(
      section,
      shuffle(
        candidates.filter((q) => q.section === section),
        rng,
      ),
    );
  }

  const seasonalTarget =
    seasonal.length === 0
      ? 0
      : Math.min(seasonal.length, Math.max(MIN_SEASONAL, Math.round(count * SEASONAL_SHARE)));
  const picked: CandidateQuestion[] = seasonal.splice(0, seasonalTarget);

  // Round-robin over sections until the daily part is full or every section is empty.
  const sections = [...bySection.values()];
  while (picked.length < count && sections.some((s) => s.length > 0)) {
    for (const pool of sections) {
      if (picked.length >= count) break;
      const next = pool.shift();
      if (next) picked.push(next);
    }
  }
  // Not enough daily questions: top up with the remaining seasonal ones.
  while (picked.length < count && seasonal.length > 0) picked.push(seasonal.shift()!);

  if (picked.length < count) throw new NotEnoughQuestionsError(count, picked.length);
  return shuffle(picked, rng);
}

/** "Another question" (TZ 4.1): same section first, any unused question otherwise. */
export function pickReplacement(
  current: CandidateQuestion,
  usedIds: ReadonlySet<string>,
  candidates: readonly CandidateQuestion[],
  rng: Rng,
): CandidateQuestion | null {
  const unused = candidates.filter((q) => !usedIds.has(q.id));
  const sameSection = unused.filter((q) => q.section === current.section);
  const pool = sameSection.length > 0 ? sameSection : unused;
  if (pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)]!;
}
