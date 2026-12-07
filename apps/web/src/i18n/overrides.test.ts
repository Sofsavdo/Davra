import { describe, expect, it } from 'vitest';
import { applyOverrides } from './overrides';

describe('applyOverrides', () => {
  const base = { home: { title: 'Davra', nested: { a: 'A' } }, n: 1 };

  it('replaces existing string keys only', () => {
    const out = applyOverrides(base, { 'home.title': 'Yangi', 'home.nested.a': 'B' });
    expect(out).toEqual({ home: { title: 'Yangi', nested: { a: 'B' } }, n: 1 });
    expect(base.home.title).toBe('Davra'); // the original is untouched
  });

  it('ignores unknown paths and non-string targets', () => {
    const out = applyOverrides(base, { 'home.missing': 'x', 'x.y.z': 'x', n: 'x', home: 'x' });
    expect(out).toEqual(base);
  });
});
