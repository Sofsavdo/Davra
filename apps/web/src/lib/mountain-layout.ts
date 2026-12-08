/**
 * Where friends' names stand on the mountain (TZ 4.1). Coordinates are in the art's 360 x 300 box.
 * The best-informed friend stands highest; a name never covers another name: when its ideal spot
 * is taken it moves sideways along the slope first, then a little up or down.
 */

export const BOX = { w: 360, h: 300 } as const;
/** The summit and the foot of the slope in the generated art. */
export const SUMMIT_Y = 34;
export const FOOT_Y = 240;

export interface NameInput {
  name: string;
  /** 0..1, share of right answers. */
  ratio: number;
}

export interface PlacedName {
  index: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const LABEL_H = 20;
/** The owner's banner sits at the bottom centre of the picture; names keep clear of it. */
const BANNER = { x: BOX.w / 2, y: BOX.h - 26, w: 220, h: 44 };
const GAP = 3;
const MAX_CHARS = 10;

/** Short display label: long names are cut so one name never fills the slope. */
export function shortName(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length > MAX_CHARS ? `${chars.slice(0, MAX_CHARS - 1).join('')}…` : chars.join('');
}

/** Width of a name pill in art units (11px bold text plus padding). */
export function labelWidth(label: string): number {
  return 16 + Array.from(label).length * 6.6;
}

/** Half the mountain's width at height `y`: the slope widens towards the foot. */
function halfWidth(y: number): number {
  return Math.max(28, (y - SUMMIT_Y) * 0.78);
}

function overlaps(a: PlacedName, b: { x: number; y: number; w: number; h: number }): boolean {
  return (
    Math.abs(a.x - b.x) * 2 < a.w + b.w + GAP * 2 && Math.abs(a.y - b.y) * 2 < a.h + b.h + GAP * 2
  );
}

export function layoutNames(names: NameInput[], max = 12): PlacedName[] {
  const order = names
    .map((n, index) => ({ ...n, index }))
    .sort((a, b) => b.ratio - a.ratio || a.index - b.index)
    .slice(0, max);
  const placed: PlacedName[] = [];
  for (const n of order) {
    const label = shortName(n.name);
    const w = labelWidth(label);
    const idealY = FOOT_Y - Math.min(1, Math.max(0, n.ratio)) * (FOOT_Y - SUMMIT_Y - 10);
    let spot: PlacedName | null = null;
    // Rows below the ideal height first (a lower rank never jumps above a higher one), then above;
    // alternate left/right along the slope.
    for (const dy of [0, 22, 44, 66, 88, 110, -22, -44]) {
      const y = Math.min(BOX.h - LABEL_H / 2 - 4, Math.max(LABEL_H / 2 + 4, idealY + dy));
      const reach = Math.min(BOX.w / 2 - w / 2 - 4, halfWidth(y));
      for (let k = 0; k <= 8 && !spot; k++) {
        const side = k === 0 ? 0 : (k % 2 === 1 ? -1 : 1) * Math.ceil(k / 2);
        const x = BOX.w / 2 + side * (w / 2 + 10);
        if (Math.abs(x - BOX.w / 2) > reach) continue;
        const candidate = { index: n.index, label, x, y, w, h: LABEL_H };
        if (!overlaps(candidate, BANNER) && !placed.some((p) => overlaps(p, candidate)))
          spot = candidate;
      }
      if (spot) break;
    }
    // Nowhere free (more names than room): skip this one rather than cover another name.
    if (spot) placed.push(spot);
  }
  return placed;
}
