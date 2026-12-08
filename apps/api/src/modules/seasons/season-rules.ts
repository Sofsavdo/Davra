/** Pure season helpers (TZ 2.3): the calendar switches seasons on by date, a skin gives answers a look. */

export const HERO_GAMES = ['biz', 'blitz', 'word_top', 'letters', 'daily', 'cards'] as const;
export type HeroGame = (typeof HERO_GAMES)[number];

export interface SeasonSkin {
  from: string;
  to: string;
  accent: string;
  /** One piece per answer, repeated in order ("a toy on the tree", "a dish on the table"). */
  elements: string[];
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function parseSkin(value: unknown): SeasonSkin | null {
  const v = value as Partial<SeasonSkin> | null;
  if (!v || typeof v !== 'object') return null;
  if (![v.from, v.to, v.accent].every((c) => typeof c === 'string' && HEX.test(c))) return null;
  if (
    !Array.isArray(v.elements) ||
    v.elements.length < 1 ||
    v.elements.length > 12 ||
    v.elements.some((e) => typeof e !== 'string' || e.length < 1 || e.length > 8)
  ) {
    return null;
  }
  return { from: v.from!, to: v.to!, accent: v.accent!, elements: v.elements };
}

export function parseNames(value: unknown): Record<string, string> | null {
  const v = value as Record<string, unknown> | null;
  if (!v || typeof v !== 'object') return null;
  const out: Record<string, string> = {};
  for (const l of ['uz', 'ru', 'en']) {
    const name = v[l];
    if (typeof name !== 'string' || name.trim().length === 0 || name.length > 60) return null;
    out[l] = name.trim();
  }
  return out;
}

/** The visual pieces earned so far: one per answer, capped so a page never grows without limit. */
export const MAX_ELEMENTS = 30;
export function elementsFor(skin: SeasonSkin, answers: number): string[] {
  const n = Math.min(Math.max(answers, 0), MAX_ELEMENTS);
  return Array.from({ length: n }, (_, i) => skin.elements[i % skin.elements.length]!);
}

/** A season is on when it is enabled and `now` is inside its dates; the latest start wins on overlap. */
export function pickActive<T extends { enabled: boolean; startsAt: Date; endsAt: Date }>(
  seasons: T[],
  now: Date,
): T | null {
  return (
    seasons
      .filter((s) => s.enabled && s.startsAt <= now && now < s.endsAt)
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0] ?? null
  );
}
