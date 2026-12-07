import { describe, expect, it } from 'vitest';
import { AGE_GROUPS, isLocale, isMinor, isRegionCode, LOCALES, REGION_CODES } from './index.js';

describe('shared constants', () => {
  it('has three launch locales', () => {
    expect(LOCALES).toEqual(['uz', 'ru', 'en']);
    expect(isLocale('uz')).toBe(true);
    expect(isLocale('kk')).toBe(false);
  });

  it('has 14 regions of Uzbekistan plus abroad', () => {
    expect(REGION_CODES).toHaveLength(15);
    expect(new Set(REGION_CODES).size).toBe(15);
    expect(isRegionCode('SA')).toBe(true);
    expect(isRegionCode('XX')).toBe(false);
  });

  it('treats every age group except 18+ as a minor', () => {
    expect(AGE_GROUPS.filter(isMinor)).toEqual(['13_15', '16_17']);
  });
});
