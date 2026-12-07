/**
 * Question quality (TZ 4.1, 11.2). A good question is one friends can guess better than
 * blindly picking the most popular answer, and whose answers are spread out.
 */

export interface QuestionStats {
  authorPicks: readonly number[];
  friendAnswers: number;
  friendCorrect: number;
}

// TODO(TZ 4.1): Q2 — move thresholds to system_settings when the admin panel lands (M5).
export const QUALITY_TARGET = { min: 0.33, max: 0.6 } as const;
export const MAX_SINGLE_OPTION_SHARE = 0.7;
export const MIN_AUTHOR_SAMPLES = 50;
export const MIN_FRIEND_SAMPLES = 200;

export type QualityVerdict =
  'insufficient_data' | 'ok' | 'retire_predictable' | 'retire_not_better_than_baseline';

export interface QualityReport {
  authors: number;
  /** Share of authors who chose the most popular option: what blind guessing achieves. */
  baseline: number | null;
  /** Share of friend answers that matched the author. */
  hitRate: number | null;
  /** Outside the 33–60% target band (report only). */
  outOfRange: boolean;
  verdict: QualityVerdict;
}

export function evaluateQuestion(stats: QuestionStats): QualityReport {
  const authors = stats.authorPicks.reduce((a, b) => a + b, 0);
  const baseline = authors > 0 ? Math.max(...stats.authorPicks) / authors : null;
  const hitRate = stats.friendAnswers > 0 ? stats.friendCorrect / stats.friendAnswers : null;
  const outOfRange =
    hitRate !== null && (hitRate < QUALITY_TARGET.min || hitRate > QUALITY_TARGET.max);

  let verdict: QualityVerdict = 'insufficient_data';
  if (authors >= MIN_AUTHOR_SAMPLES && baseline !== null && baseline > MAX_SINGLE_OPTION_SHARE) {
    verdict = 'retire_predictable';
  } else if (stats.friendAnswers >= MIN_FRIEND_SAMPLES && authors >= MIN_AUTHOR_SAMPLES) {
    verdict =
      hitRate !== null && baseline !== null && hitRate <= baseline
        ? 'retire_not_better_than_baseline'
        : 'ok';
  }
  return { authors, baseline, hitRate, outOfRange, verdict };
}
