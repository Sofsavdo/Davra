/** Pure streak rules (TZ 2.3): consecutive days, rewards at 3/7/30, one free freeze a week. */

export const STREAK_MILESTONES = [3, 7, 30] as const;

export interface StreakState {
  current: number;
  best: number;
  /** Tashkent day (`YYYY-MM-DD`) of the last counted activity. */
  lastDay: string | null;
  /** First day of the current run; part of the reward key so a new run can earn rewards again. */
  startDay: string | null;
  /** ISO week (`YYYY-Www`) in which the free freeze was last used. */
  freezeWeek: string | null;
}

export const EMPTY_STREAK: StreakState = {
  current: 0,
  best: 0,
  lastDay: null,
  startDay: null,
  freezeWeek: null,
};

const DAY_MS = 86_400_000;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** ISO week key of a `YYYY-MM-DD` day, e.g. `2026-W50` (weeks start on Monday). */
export function isoWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
  date.setUTCDate(date.getUTCDate() - weekday + 3); // the Thursday of this week decides the year
  const year = date.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(year, 0, 4));
  const week =
    1 +
    Math.round(
      ((date.getTime() - firstThursday.getTime()) / DAY_MS -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export interface Advance {
  state: StreakState;
  /** The activity was already counted today. */
  unchanged: boolean;
  /** A missed day was covered by the weekly freeze. */
  freezeUsed: boolean;
  /** A run of `brokeFrom` days ended and a new one began. */
  brokeFrom: number;
  /** Milestones reached by this step. */
  milestones: number[];
}

/** Counts activity on `today`. */
export function advance(state: StreakState, today: string): Advance {
  const unchanged = { state, unchanged: true, freezeUsed: false, brokeFrom: 0, milestones: [] };
  if (state.lastDay === today) return unchanged;
  if (state.lastDay !== null && daysBetween(state.lastDay, today) < 0) return unchanged;

  const gap = state.lastDay === null ? null : daysBetween(state.lastDay, today);
  let current: number;
  let startDay = state.startDay;
  let freezeWeek = state.freezeWeek;
  let freezeUsed = false;
  let brokeFrom = 0;

  if (gap === 1) {
    current = state.current + 1;
  } else if (gap === 2 && freezeAvailable(state, today)) {
    // Exactly one day missed: the weekly freeze keeps the run alive.
    current = state.current + 1;
    freezeWeek = isoWeek(addDays(today, -1));
    freezeUsed = true;
  } else {
    brokeFrom = gap === null ? 0 : state.current;
    current = 1;
    startDay = today;
  }
  if (startDay === null) startDay = today;

  const next: StreakState = {
    current,
    best: Math.max(state.best, current),
    lastDay: today,
    startDay,
    freezeWeek,
  };
  const milestones = STREAK_MILESTONES.filter((m) => m === current);
  return { state: next, unchanged: false, freezeUsed, brokeFrom, milestones };
}

/** The freeze is free once per ISO week; the week of the missed day counts. */
export function freezeAvailable(state: StreakState, today: string): boolean {
  return state.freezeWeek !== isoWeek(addDays(today, -1));
}

/** What to show today: a run is alive if it was counted yesterday/today, or one freeze can still save it. */
export function liveStreak(state: StreakState, today: string): number {
  if (state.lastDay === null) return 0;
  const gap = daysBetween(state.lastDay, today);
  if (gap <= 1) return state.current;
  if (gap === 2 && freezeAvailable(state, today)) return state.current;
  return 0;
}

export function nextMilestone(current: number): number | null {
  return STREAK_MILESTONES.find((m) => m > current) ?? null;
}
