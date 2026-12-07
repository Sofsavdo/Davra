/** BIZ friendship test constants shared by API and web (TZ 4.1, 2.3). */

export const QUIZ_QUESTION_COUNTS = [10, 15, 20] as const;
export const QUIZ_MIN_QUESTIONS = 10;
export const QUIZ_MAX_QUESTIONS = 30;
export const QUIZ_OPTION_COUNT = 4;

/** The 6 daily sections plus the seasonal one (TZ 4.1). */
export const QUESTION_SECTIONS = [
  'character',
  'food',
  'habits',
  'what_if',
  'friends',
  'school_work',
] as const;
export type QuestionSection = (typeof QUESTION_SECTIONS)[number] | 'seasonal';

/** Friend-count tiers of a shared object (TZ 2.3): 3 → Silver, 10 → Gold, 25 → Diamond. */
export const TIERS = [
  { tier: 'silver', friends: 3 },
  { tier: 'gold', friends: 10 },
  { tier: 'diamond', friends: 25 },
] as const;
export type Tier = 'none' | (typeof TIERS)[number]['tier'];

export function tierFor(friends: number): Tier {
  let current: Tier = 'none';
  for (const t of TIERS) if (friends >= t.friends) current = t.tier;
  return current;
}

/** Next tier and how many more friends it needs, or null at the top. */
export function nextTier(friends: number): { tier: Tier; remaining: number } | null {
  const next = TIERS.find((t) => friends < t.friends);
  return next ? { tier: next.tier, remaining: next.friends - friends } : null;
}
