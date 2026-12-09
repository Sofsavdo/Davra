import { describe, expect, it } from 'vitest';
import { BLITZ_CATEGORIES } from '../modules/blitz/blitz-scoring';
import { blitzSeed } from './blitz-questions';

describe('BLITZ seed pool (TZ 4.4)', () => {
  const items = blitzSeed();

  it('keeps every category and language pool large enough so rounds differ', () => {
    const min: Record<string, number> = {
      general: 120,
      english: 120,
      logic: 100,
      math: 100,
      science: 40,
      uzbekistan: 40,
    };
    for (const [category, floor] of Object.entries(min)) {
      for (const lang of ['uz', 'ru', 'en']) {
        const n = items.filter((q) => q.category === category && q.lang === lang).length;
        expect(n, `${category}/${lang}`).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it('only uses categories the API accepts', () => {
    for (const q of items) expect(BLITZ_CATEGORIES as readonly string[]).toContain(q.category);
  });

  it('never repeats a question text within a category and language', () => {
    const seen = new Set<string>();
    for (const q of items) {
      const key = `${q.lang}|${q.category}|${q.text}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it('has four distinct options per question', () => {
    for (const q of items) {
      expect(new Set(q.options).size, q.text).toBe(4);
    }
  });
});
