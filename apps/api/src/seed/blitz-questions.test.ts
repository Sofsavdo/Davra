import { describe, expect, it } from 'vitest';
import { blitzSeed } from './blitz-questions';

describe('BLITZ seed pool (TZ 4.4)', () => {
  const items = blitzSeed();

  it('has at least 40 questions per category and language so rounds differ', () => {
    for (const category of ['general', 'english', 'logic']) {
      for (const lang of ['uz', 'ru', 'en']) {
        const n = items.filter((q) => q.category === category && q.lang === lang).length;
        // english has uz/ru word items and en grammar items, each pool is large enough
        expect(n, `${category}/${lang}`).toBeGreaterThanOrEqual(40);
      }
    }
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
