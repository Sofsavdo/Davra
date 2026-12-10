import { createHash } from 'node:crypto';

/**
 * Unlock rules and the daily word reveal of secret letters (TZ 4.2). Pure functions, so the schedule
 * can be tested with a fake clock. All calendar rules use Tashkent time (UTC+5, no daylight saving).
 */

export type UnlockRule = 'date' | 'weekly' | 'friends' | 'birthday';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const TZ_OFFSET = 5 * HOUR;

/** Friends needed for the `friends` rule (TZ 4.2). */
export const FRIENDS_TO_UNLOCK = 3;

/** Next Sunday 21:00 Tashkent strictly after `after` (TZ 4.2). */
export function nextSundayNine(after: Date): Date {
  const local = after.getTime() + TZ_OFFSET;
  const midnight = Math.floor(local / DAY) * DAY;
  const weekday = new Date(midnight).getUTCDay(); // 0 = Sunday
  let candidate = midnight + ((7 - weekday) % 7) * DAY + 21 * HOUR;
  if (candidate <= local) candidate += 7 * DAY;
  return new Date(candidate - TZ_OFFSET);
}

// A fixed Sunday (2026-01-04, Tashkent) anchors the "every N weeks" letter days, so every box
// shares the same letter day.
const LETTER_DAY_ANCHOR = Date.UTC(2026, 0, 4, 21) - TZ_OFFSET;
const WEEK = 7 * DAY;

/**
 * The next letter day strictly after `after`: Sunday 21:00 Tashkent every `everyWeeks` weeks,
 * the same moment for everyone (owner, 2026-12: the app sets the rule, not the user).
 */
export function nextLetterDay(after: Date, everyWeeks = 1): Date {
  const period = Math.max(1, Math.floor(everyWeeks)) * WEEK;
  const since = after.getTime() - LETTER_DAY_ANCHOR;
  const n = Math.floor(since / period) + 1;
  return new Date(LETTER_DAY_ANCHOR + n * period);
}

/**
 * Next birthday 00:00 Tashkent strictly after `after`. A 29 February birthday opens on 1 March
 * in years without a leap day.
 */
export function nextBirthday(month: number, day: number, after: Date): Date {
  const year = new Date(after.getTime() + TZ_OFFSET).getUTCFullYear();
  for (const y of [year, year + 1]) {
    const at = Date.UTC(y, month - 1, day) - TZ_OFFSET;
    if (at > after.getTime()) return new Date(at);
  }
  return new Date(Date.UTC(year + 2, month - 1, day) - TZ_OFFSET);
}

export interface BoxRule {
  unlockRule: UnlockRule;
  unlockAt: Date | null;
  birthdayMonth: number | null;
  birthdayDay: number | null;
}

/** When a letter written at `createdAt` opens; null for the `friends` rule (depends on friends, not time). */
export function opensAtFor(box: BoxRule, createdAt: Date): Date | null {
  switch (box.unlockRule) {
    case 'date':
      return box.unlockAt;
    case 'weekly':
      return nextSundayNine(createdAt);
    case 'birthday':
      return box.birthdayMonth && box.birthdayDay
        ? nextBirthday(box.birthdayMonth, box.birthdayDay, createdAt)
        : null;
    case 'friends':
      return null;
  }
}

/** A box is only usable once its rule is complete (a date or a birthday is chosen). */
export function isRuleComplete(box: BoxRule): boolean {
  if (box.unlockRule === 'date') return box.unlockAt !== null;
  if (box.unlockRule === 'birthday') return box.birthdayMonth !== null && box.birthdayDay !== null;
  return true;
}

export function isOpen(
  box: BoxRule,
  letter: { opensAt: Date | null },
  friendsPlayed: number,
  now: Date,
): boolean {
  if (letter.opensAt !== null) return letter.opensAt.getTime() <= now.getTime();
  // letters written before letter days existed under the old "3 friends" rule
  return box.unlockRule === 'friends' && friendsPlayed >= FRIENDS_TO_UNLOCK;
}

/** Words of a letter that count for the reveal game: tokens with at least one letter or digit (Q6). */
function revealableIndexes(tokens: string[]): number[] {
  const out: number[] = [];
  tokens.forEach((t, i) => {
    if (/[\p{L}\p{N}]/u.test(t)) out.push(i);
  });
  return out;
}

/** 00:00 Tashkent of the calendar day that contains `at`. */
export function tashkentDayStart(at: Date): Date {
  return new Date(Math.floor((at.getTime() + TZ_OFFSET) / DAY) * DAY - TZ_OFFSET);
}

/**
 * Daily word reveal: every Tashkent calendar day after the day a letter was written opens one more
 * word (a letter that arrived yesterday shows one word this morning), in an order fixed by the
 * letter id (Q6). Hidden words are returned as `null` so the text never leaves the server.
 */
export function revealedWords(
  letterId: string,
  body: string,
  createdAt: Date,
  now: Date,
): (string | null)[] {
  const tokens = body.split(/\s+/).filter((t) => t.length > 0);
  const order = revealableIndexes(tokens).sort((a, b) => {
    const ka = createHash('sha256').update(`${letterId}:${a}`).digest('hex');
    const kb = createHash('sha256').update(`${letterId}:${b}`).digest('hex');
    return ka < kb ? -1 : 1;
  });
  const days = Math.max(
    0,
    Math.round((tashkentDayStart(now).getTime() - tashkentDayStart(createdAt).getTime()) / DAY),
  );
  const open = new Set(order.slice(0, days));
  return tokens.map((t, i) => (open.has(i) || !/[\p{L}\p{N}]/u.test(t) ? t : null));
}
