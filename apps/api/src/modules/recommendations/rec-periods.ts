/** Day and week boundaries for the prize recommendation lists. Uzbekistan time, UTC+5, no daylight saving. */
export type RecPeriodType = 'day' | 'week';

const TZ_OFFSET_MS = 5 * 3600_000;
const DAY_MS = 86_400_000;

const keyOfLocalMs = (localMs: number): string => new Date(localMs).toISOString().slice(0, 10);

/** Start of the local day containing `now`, as local-midnight milliseconds (pretending local time is UTC). */
const localMidnight = (now: Date): number =>
  Math.floor((now.getTime() + TZ_OFFSET_MS) / DAY_MS) * DAY_MS;

/** Key of the period that contains `now`: the day itself, or the Monday of its week (`YYYY-MM-DD`). */
export function periodKeyOf(type: RecPeriodType, now: Date): string {
  const midnight = localMidnight(now);
  if (type === 'day') return keyOfLocalMs(midnight);
  const sinceMonday = (new Date(midnight).getUTCDay() + 6) % 7;
  return keyOfLocalMs(midnight - sinceMonday * DAY_MS);
}

/** Half-open range `[start, end)` of a period, as real instants. */
export function periodRange(type: RecPeriodType, key: string): { start: Date; end: Date } {
  const startLocal = Date.parse(`${key}T00:00:00.000Z`);
  const start = new Date(startLocal - TZ_OFFSET_MS);
  return { start, end: new Date(start.getTime() + (type === 'day' ? 1 : 7) * DAY_MS) };
}

/** The `count` most recent periods that are already over, oldest first. */
export function closedPeriodKeys(type: RecPeriodType, now: Date, count: number): string[] {
  const span = (type === 'day' ? 1 : 7) * DAY_MS;
  const currentStart = Date.parse(`${periodKeyOf(type, now)}T00:00:00.000Z`);
  const keys: string[] = [];
  for (let i = count; i >= 1; i -= 1) keys.push(keyOfLocalMs(currentStart - i * span));
  return keys;
}
