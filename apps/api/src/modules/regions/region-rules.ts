/** Pure regions-contest rules (TZ 2.1, 2.3): monthly seasons, ranked by points. */
import { REGION_CODES } from '@davra/shared';

/** The season is the calendar month (Tashkent), e.g. `2026-12` (TODO(TZ 2.3): Q86). */
export function seasonOf(day: string): string {
  return day.slice(0, 7);
}

export function seasonEnd(season: string): string {
  const [y, m] = season.split('-').map(Number) as [number, number];
  const next = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1));
  return next.toISOString().slice(0, 10);
}

export interface RegionTotal {
  region: string;
  points: number;
  players: number;
}

/** Every region appears (14 + abroad); points descending, ties by the fixed region order. */
export function rankRegions(totals: RegionTotal[]): (RegionTotal & { rank: number })[] {
  const byRegion = new Map(totals.map((t) => [t.region, t]));
  return REGION_CODES.map((region) => byRegion.get(region) ?? { region, points: 0, players: 0 })
    .map((t, order) => ({ ...t, order }))
    .sort((a, b) => b.points - a.points || a.order - b.order)
    .map(({ order: _order, ...t }, i) => ({ ...t, rank: i + 1 }));
}

/** How many points a person may still add today. */
export function capRemaining(cap: number, alreadyToday: number): number {
  return Math.max(0, cap - alreadyToday);
}
