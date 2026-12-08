import { describe, expect, it } from 'vitest';
import { cleanTexts, localized, phaseOf } from './prediction-rules';

describe('prediction rules (TZ 4.7)', () => {
  it('derives the phase from status and deadline', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    const later = new Date('2026-12-08T11:00:00Z');
    const before = new Date('2026-12-08T09:00:00Z');
    expect(phaseOf('open', later, now)).toBe('open');
    expect(phaseOf('open', before, now)).toBe('closed');
    expect(phaseOf('resolved', before, now)).toBe('resolved');
    expect(phaseOf('cancelled', later, now)).toBe('cancelled');
  });
  it('falls back to Uzbek when a language is missing', () => {
    expect(localized({ uz: 'A', ru: 'Б' }, 'ru')).toBe('Б');
    expect(localized({ uz: 'A' }, 'en')).toBe('A');
    expect(localized({ uz: 'A' }, 'xx')).toBe('A');
  });
  it('requires Uzbek text and rejects overlong text', () => {
    expect(cleanTexts({ uz: '  Gol   soni ', ru: '' })).toEqual({ uz: 'Gol soni' });
    expect(cleanTexts({ ru: 'x' })).toBeNull();
    expect(cleanTexts({ uz: 'x'.repeat(201) })).toBeNull();
    expect(cleanTexts('x')).toBeNull();
  });
});
