import { describe, expect, it } from 'vitest';
import { dayKey, wordTopCandidates } from './daily-rules';

describe('dayKey', () => {
  it('changes at midnight in Tashkent (UTC+5)', () => {
    expect(dayKey(new Date('2026-12-08T18:59:59Z'))).toBe('2026-12-08');
    expect(dayKey(new Date('2026-12-08T19:00:00Z'))).toBe('2026-12-09');
  });
});

describe('wordTopCandidates', () => {
  it('prefers letters in the language, then translations into it', () => {
    const c = wordTopCandidates('uz');
    expect(c[0]).toEqual({ mode: 'letters', lang: 'uz' });
    expect(c.slice(1).every((x) => x.mode === 'translate' && x.to === 'uz')).toBe(true);
    expect(c).toHaveLength(3);
  });
});
