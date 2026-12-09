'use client';

import { useProgressQuery } from './queries';

export type Progress = {
  xp: {
    xpTotal: number;
    level: number;
    levelStartXp: number;
    nextLevelXp: number;
    rank: {
      code: 'bronze' | 'silver' | 'gold' | 'diamond' | 'boss' | 'emperor';
      index: number;
      fromXp: number;
      nextXp: number | null;
      nextCode: 'bronze' | 'silver' | 'gold' | 'diamond' | 'boss' | 'emperor' | null;
    };
  };
  /** People who joined through this person's links. */
  invited: number;
  heroGender: 'male' | 'female' | null;
  regionCode: string | null;
  streak: {
    current: number;
    best: number;
    playedToday: boolean;
    freezeAvailable: boolean;
    nextMilestone: number | null;
    rewards: { milestone: number; earnedAt: string }[];
  };
  league: {
    week: string;
    daysLeft: number;
    tier: number;
    maxTier: number;
    joined: boolean;
    groupSize: number;
    promotionSlots: number;
    me: { rank: number; xp: number; zone: 'promotion' | 'safe' } | null;
    standings: { rank: number; name: string; xp: number; isMe: boolean }[];
    last: { week: string; tier: number; rank: number; promoted: boolean } | null;
  };
};

/** Progress for the signed-in person; undefined while loading, null on error or when signed out. */
export function useProgress(enabled: boolean): Progress | null | undefined {
  const data = useProgressQuery().data;
  return enabled ? data : null;
}

/** 0..1 progress inside the current rank (full at the top rank). */
export function levelRatio(xp: Progress['xp']): number {
  const { fromXp, nextXp } = xp.rank;
  if (nextXp === null) return 1;
  return Math.min(1, Math.max(0, (xp.xpTotal - fromXp) / Math.max(1, nextXp - fromXp)));
}
