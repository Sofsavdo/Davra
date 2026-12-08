/** Pure weekly-league rules (TZ 2.3): groups of 30, ranked by XP, the top 5 move up. */
import { addDays, daysBetween } from '../streaks/streak-rules';

export const GROUP_SIZE = 30;
export const PROMOTE_TOP = 5;
export const MAX_TIER = 10;

/** Monday (`YYYY-MM-DD`) of the week that contains the Tashkent day `day`. */
export function weekStartOf(day: string): string {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

export function weekEndOf(weekStart: string): string {
  return addDays(weekStart, 7);
}

export interface Standing {
  userId: string;
  xp: number;
  joinedAt: Date;
}

/** XP descending; ties go to who joined first, then a stable id order. */
export function rank<T extends Standing>(rows: T[]): (T & { rank: number })[] {
  return [...rows]
    .sort(
      (a, b) =>
        b.xp - a.xp ||
        a.joinedAt.getTime() - b.joinedAt.getTime() ||
        a.userId.localeCompare(b.userId),
    )
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

/**
 * How many of a group move up. A tiny group cannot send five people up (nobody would be left to
 * beat), so at most half go; a lone player never moves (TODO(TZ 2.3): Q84).
 */
export function promotionSlots(groupSize: number): number {
  if (groupSize < 2) return 0;
  return Math.max(1, Math.min(PROMOTE_TOP, Math.floor(groupSize / 2)));
}

export function isPromoted(rankInGroup: number, xp: number, groupSize: number): boolean {
  return xp > 0 && rankInGroup <= promotionSlots(groupSize);
}

export function nextTier(tier: number, promoted: boolean): number {
  return promoted ? Math.min(MAX_TIER, tier + 1) : tier;
}

/** Whole days left in the week, for "ends in N days". */
export function daysLeft(weekStart: string, today: string): number {
  return Math.max(0, daysBetween(today, weekEndOf(weekStart)));
}
