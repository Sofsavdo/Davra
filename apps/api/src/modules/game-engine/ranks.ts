/**
 * Rank tiers. XP is the single progress number; a rank is only a named band of it (owner decision
 * 2026-12-09: bronze up to 1000 XP, silver up to 5000, gold up to 15000, then diamond, boss, emperor).
 * TODO(TZ 2.3): the diamond/boss/emperor thresholds are not fixed in the TZ - see docs/open-questions.md (Q73).
 */
export const RANKS = [
  { code: 'bronze', from: 0 },
  { code: 'silver', from: 1000 },
  { code: 'gold', from: 5000 },
  { code: 'diamond', from: 15000 },
  { code: 'boss', from: 40000 },
  { code: 'emperor', from: 100000 },
] as const;

export type RankCode = (typeof RANKS)[number]['code'];

export interface RankInfo {
  code: RankCode;
  /** 0-based position in RANKS; the hero art follows it. */
  index: number;
  fromXp: number;
  /** XP where the next rank starts, null at the top. */
  nextXp: number | null;
  nextCode: RankCode | null;
}

export function rankFor(xpTotal: number): RankInfo {
  let index = 0;
  for (let i = 0; i < RANKS.length; i += 1) if (xpTotal >= RANKS[i]!.from) index = i;
  const next = RANKS[index + 1];
  return {
    code: RANKS[index]!.code,
    index,
    fromXp: RANKS[index]!.from,
    nextXp: next?.from ?? null,
    nextCode: next?.code ?? null,
  };
}
