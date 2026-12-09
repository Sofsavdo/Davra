/**
 * Notification rules (TZ 2.3, 4.1, 9.2). Pure functions so the caps can be tested with a fake clock.
 */

export type NotificationPriorityName = 'security' | 'prize' | 'service' | 'ads';

/** BullMQ priority: a lower number is served first (TZ 9.2: security > prize > service > ads). */
export const QUEUE_PRIORITY: Record<NotificationPriorityName, number> = {
  security: 1,
  prize: 2,
  service: 3,
  ads: 4,
};

export interface KindPolicy {
  priority: NotificationPriorityName;
  /** Messages of this kind per user per local day; null = no cap. */
  dailyCap: number | null;
  /** What happens above the cap. */
  overflow: 'digest' | 'skip';
}

/** Service messages: at most 2 a day (TZ 2.3). */
export const DEFAULT_SERVICE_CAP = 2;

// TODO(TZ 4.1, 2.3): Q38 — new-answer notifications follow TZ 4.1 (5 a day, then a digest) rather than
// the general 2-a-day service cap.
export const KIND_POLICIES: Record<string, KindPolicy> = {
  quiz_answer: { priority: 'service', dailyCap: 5, overflow: 'digest' },
  // "A secret letter arrived": up to 3 a day, the rest are dropped (the inbox shows them all).
  letter_received: { priority: 'service', dailyCap: 3, overflow: 'skip' },
  quiz_digest: { priority: 'service', dailyCap: null, overflow: 'skip' },
  // Prize messages outrank service ones and are never capped (TZ 9.2).
  prize_won: { priority: 'prize', dailyCap: null, overflow: 'skip' },
  prize_expiring: { priority: 'prize', dailyCap: null, overflow: 'skip' },
};

export function policyFor(kind: string): KindPolicy {
  return (
    KIND_POLICIES[kind] ?? { priority: 'service', dailyCap: DEFAULT_SERVICE_CAP, overflow: 'skip' }
  );
}

export type Decision = 'send' | 'digest' | 'skip';

export function decide(policy: KindPolicy, alreadyToday: number): Decision {
  if (policy.dailyCap === null || alreadyToday < policy.dailyCap) return 'send';
  return policy.overflow;
}

/** Uzbekistan time (UTC+5, no daylight saving). */
const TZ_OFFSET_MS = 5 * 3600_000;
const DAY_MS = 86_400_000;
/** Digests go out at 20:00 local time. */
export const DIGEST_HOUR = 20;

export function localDayStart(now: Date): Date {
  const local = now.getTime() + TZ_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - TZ_OFFSET_MS);
}

/** `YYYY-MM-DD` of the local day, used in digest job ids. */
export function localDayKey(now: Date): string {
  return new Date(localDayStart(now).getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

/** Delay until today's digest time; if it has passed, a short delay so the digest still goes today. */
export function digestDelayMs(now: Date, minDelayMs = 15 * 60_000): number {
  const target = localDayStart(now).getTime() + DIGEST_HOUR * 3600_000;
  return Math.max(target - now.getTime(), minDelayMs);
}
