import { describe, expect, it } from 'vitest';
import { BOX, layoutNames, shortName } from './mountain-layout';

function overlap(a: { x: number; y: number; w: number; h: number }, b: typeof a) {
  return Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
}

describe('mountain name layout', () => {
  it('puts the best-informed friend highest', () => {
    const placed = layoutNames([
      { name: 'Ali', ratio: 0.3 },
      { name: 'Vali', ratio: 1 },
      { name: 'Gani', ratio: 0.6 },
    ]);
    const y = (name: string) => placed.find((p) => p.label === name)!.y;
    expect(y('Vali')).toBeLessThan(y('Gani'));
    expect(y('Gani')).toBeLessThan(y('Ali'));
  });

  it('never lets two names cover each other, even with equal scores', () => {
    const names = Array.from({ length: 12 }, (_, i) => ({
      name: `Do'stjon${i}`,
      ratio: i < 6 ? 1 : 0.5,
    }));
    const placed = layoutNames(names);
    expect(placed.length).toBeGreaterThanOrEqual(10);
    for (const a of placed) {
      expect(a.x - a.w / 2).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w / 2).toBeLessThanOrEqual(BOX.w);
      for (const b of placed) if (a !== b) expect(overlap(a, b)).toBe(false);
    }
  });

  it('cuts long names', () => {
    expect(shortName('Abdurahmonbek')).toBe('Abdurahmo…');
    expect(shortName('Ali')).toBe('Ali');
  });
});
