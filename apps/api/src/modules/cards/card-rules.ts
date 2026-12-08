/** Pure card-constructor rules (TZ 4.3): who may use which template, and what a template looks like. */

export type Unlock =
  | { type: 'free' }
  | { type: 'level'; level: number }
  | { type: 'friends'; count: number }
  | { type: 'streak'; milestone: number }
  | { type: 'sponsor'; campaignId: string }
  | { type: 'sponsor_visit'; campaignId: string; url: string };

export interface CardStyle {
  from: string;
  to: string;
  accent: string;
  emoji: string;
}

/** What is known about a person; only the parts a template needs are filled in. */
export interface Facts {
  level: number;
  friends: number;
  streakMilestones: number[];
  subscribedCampaigns: string[];
}

export interface UnlockState {
  unlocked: boolean;
  /** For the progress line "2 of 3 friends". */
  have: number;
  need: number;
}

export function evaluate(unlock: Unlock, facts: Facts): UnlockState {
  switch (unlock.type) {
    case 'free':
      return { unlocked: true, have: 1, need: 1 };
    case 'level':
      return {
        unlocked: facts.level >= unlock.level,
        have: Math.min(facts.level, unlock.level),
        need: unlock.level,
      };
    case 'friends':
      return {
        unlocked: facts.friends >= unlock.count,
        have: Math.min(facts.friends, unlock.count),
        need: unlock.count,
      };
    case 'streak': {
      const done = facts.streakMilestones.includes(unlock.milestone);
      return { unlocked: done, have: done ? 1 : 0, need: 1 };
    }
    case 'sponsor': {
      const done = facts.subscribedCampaigns.includes(unlock.campaignId);
      return { unlocked: done, have: done ? 1 : 0, need: 1 };
    }
    case 'sponsor_visit':
      // Opened only by the visit itself (recorded as an unlock), never by facts.
      return { unlocked: false, have: 0, need: 1 };
  }
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function parseStyle(value: unknown): CardStyle | null {
  const v = value as Partial<CardStyle> | null;
  if (!v || typeof v !== 'object') return null;
  if (![v.from, v.to, v.accent].every((c) => typeof c === 'string' && HEX.test(c))) return null;
  if (typeof v.emoji !== 'string' || v.emoji.length < 1 || v.emoji.length > 8) return null;
  return { from: v.from!, to: v.to!, accent: v.accent!, emoji: v.emoji };
}

export function parseUnlock(value: unknown): Unlock | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== 'object') return null;
  const int = (x: unknown, max: number) =>
    typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= max;
  const uuid = (x: unknown) => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x);
  switch (v.type) {
    case 'free':
      return { type: 'free' };
    case 'level':
      return int(v.level, 100) ? { type: 'level', level: v.level as number } : null;
    case 'friends':
      return int(v.count, 1000) ? { type: 'friends', count: v.count as number } : null;
    case 'streak':
      return int(v.milestone, 365) ? { type: 'streak', milestone: v.milestone as number } : null;
    case 'sponsor':
      return uuid(v.campaignId) ? { type: 'sponsor', campaignId: v.campaignId as string } : null;
    case 'sponsor_visit':
      return uuid(v.campaignId) &&
        typeof v.url === 'string' &&
        /^https:\/\/[^\s]{3,300}$/.test(v.url)
        ? { type: 'sponsor_visit', campaignId: v.campaignId as string, url: v.url }
        : null;
    default:
      return null;
  }
}

export const CARD_NAME_MAX = 40;
export const CARD_WISH_MAX = 150;
