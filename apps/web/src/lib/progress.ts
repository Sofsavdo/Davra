'use client';

import { useProgressQuery } from './queries';

export type Progress = {
  xp: { xpTotal: number; level: number; levelStartXp: number; nextLevelXp: number };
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

/** 0..1 progress inside the current level. */
export function levelRatio(xp: Progress['xp']): number {
  const span = xp.nextLevelXp - xp.levelStartXp;
  return span > 0 ? Math.min(1, Math.max(0, (xp.xpTotal - xp.levelStartXp) / span)) : 1;
}
