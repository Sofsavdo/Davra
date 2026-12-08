/**
 * Level curve: level L starts at `base * L * (L - 1) / 2` XP (triangular), so each level costs
 * `base` XP more than the one before. `base` is an admin setting (TZ 8.2.12).
 * TODO(TZ 2.3): the exact XP/level rules are not fixed in the TZ - see docs/open-questions.md (Q73).
 */
export function levelFor(xpTotal: number, base: number): number {
  if (xpTotal <= 0) return 1;
  // Largest L with base * L * (L - 1) / 2 <= xp  =>  L = floor((1 + sqrt(1 + 8 xp / base)) / 2)
  return Math.floor((1 + Math.sqrt(1 + (8 * xpTotal) / base)) / 2);
}

/** Total XP at which `level` begins. */
export function xpForLevel(level: number, base: number): number {
  return (base * level * (level - 1)) / 2;
}
