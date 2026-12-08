import { describe, expect, it } from 'vitest';
import { elementsFor, parseNames, parseSkin, pickActive } from './season-rules';

const skin = { from: '#112233', to: '#445566', accent: '#ffffff', elements: ['🎄', '⭐', '🎁'] };

describe('skin', () => {
  it('adds one element per answer, in order, repeating and capped', () => {
    expect(elementsFor(skin, 0)).toEqual([]);
    expect(elementsFor(skin, 4)).toEqual(['🎄', '⭐', '🎁', '🎄']);
    expect(elementsFor(skin, 500)).toHaveLength(30);
  });
  it('validates colours and elements', () => {
    expect(parseSkin(skin)).not.toBeNull();
    expect(parseSkin({ ...skin, from: 'red' })).toBeNull();
    expect(parseSkin({ ...skin, elements: [] })).toBeNull();
    expect(parseNames({ uz: 'A', ru: 'Б', en: 'C' })).toEqual({ uz: 'A', ru: 'Б', en: 'C' });
    expect(parseNames({ uz: 'A' })).toBeNull();
  });
});

describe('pickActive', () => {
  const d = (s: string) => new Date(s);
  const seasons = [
    { code: 'a', enabled: true, startsAt: d('2026-12-01'), endsAt: d('2027-01-01') },
    { code: 'b', enabled: true, startsAt: d('2026-12-20'), endsAt: d('2027-01-10') },
    { code: 'c', enabled: false, startsAt: d('2026-12-25'), endsAt: d('2027-02-01') },
  ];
  it('switches on by date, the latest start wins, disabled ones never', () => {
    expect(pickActive(seasons, d('2026-12-10'))?.code).toBe('a');
    expect(pickActive(seasons, d('2026-12-28'))?.code).toBe('b');
    expect(pickActive(seasons, d('2027-01-20'))).toBeNull();
    expect(pickActive(seasons, d('2027-01-01'))?.code).toBe('b');
  });
});
