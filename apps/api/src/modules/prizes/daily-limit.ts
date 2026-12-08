/**
 * Dynamic daily limit of one prize type (TZ 6.6):
 *   min(active players × k, remaining stock / remaining days, daily maximum)
 * raised to the daily minimum, but never above what is left in stock.
 */
export interface LimitInput {
  activePlayers: number;
  k: number;
  remaining: number;
  daysLeft: number;
  min: number;
  max: number;
}

export function computeDailyLimit(i: LimitInput): number {
  const days = Math.max(1, Math.floor(i.daysLeft));
  const byPlayers = Math.floor(i.activePlayers * i.k);
  const byStock = Math.ceil(i.remaining / days);
  const formula = Math.min(byPlayers, byStock, i.max);
  return Math.max(0, Math.min(i.remaining, Math.max(i.min, formula)));
}
