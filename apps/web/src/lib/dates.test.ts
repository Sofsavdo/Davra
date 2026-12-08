import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from './dates';

describe('Uzbek dates', () => {
  it('spells the month instead of the browser fallback "M12"', () => {
    const d = new Date(2026, 11, 13, 16, 5);
    expect(formatDateTime(d, 'uz')).toBe('13-dekabr, 16:05');
    expect(formatDate(d, 'uz')).toBe('13-dekabr 2026');
    expect(formatDateTime(d, 'en')).toMatch(/Dec/);
  });
});
