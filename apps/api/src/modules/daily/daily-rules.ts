/** Pure daily-challenge helpers (TZ 2.3). */

const TASHKENT_OFFSET_MS = 5 * 3_600_000;

/** The calendar day in Tashkent as `YYYY-MM-DD`: the day changes at local midnight for everybody. */
export function dayKey(now: Date): string {
  return new Date(now.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Questions in the daily BLITZ round. */
export const DAILY_BLITZ_QUESTIONS = 5;

export type DailyGame = 'blitz' | 'word_top';
export const DAILY_GAMES: readonly DailyGame[] = ['blitz', 'word_top'];

/** Start parameters tried in order for the SO'Z TOP part; the first that has enough content wins. */
export function wordTopCandidates(lang: string): Record<string, unknown>[] {
  const others = ['en', 'ru', 'uz'].filter((l) => l !== lang);
  return [
    { mode: 'letters', lang },
    ...others.map((from) => ({ mode: 'translate', from, to: lang })),
  ];
}
