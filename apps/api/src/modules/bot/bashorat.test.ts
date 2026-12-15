import { describe, expect, it } from 'vitest';
import { BASHORAT_LINES, bashoratText, pickBashorat, shortName, tashkentDay } from './bashorat';
import { BOT_LOCALES } from './bot.messages';

describe('bashorat', () => {
  it('has the same number of lines in every language', () => {
    const { uz } = BASHORAT_LINES;
    for (const locale of BOT_LOCALES) {
      const lines = BASHORAT_LINES[locale];
      expect(lines.main.length, locale).toBe(uz.main.length);
      expect(lines.months.length, locale).toBe(12);
      expect(lines.words.length, locale).toBe(uz.words.length);
      for (const line of [...lines.main, ...lines.months, ...lines.words]) {
        expect(line.trim().length, `${locale}: ${line}`).toBeGreaterThan(0);
      }
    }
  });

  it('gives the same prediction for the same person and day, and varies across days', () => {
    const today = pickBashorat(123456789, '2026-12-20');
    expect(pickBashorat(123456789, '2026-12-20')).toEqual(today);
    const week = ['21', '22', '23', '24', '25', '26', '27'].map((d) =>
      JSON.stringify(pickBashorat(123456789, `2026-12-${d}`)),
    );
    expect(new Set(week).size).toBeGreaterThan(1);
    const { main, months, words } = BASHORAT_LINES.uz;
    for (let id = 1; id < 500; id++) {
      const p = pickBashorat(id, '2026-12-20');
      expect(p.main).toBeLessThan(main.length);
      expect(p.month).toBeLessThan(months.length);
      expect(p.word).toBeLessThan(words.length);
    }
  });

  it('uses the Tashkent calendar day', () => {
    // 20:30 UTC on Dec 31 is already Jan 1 in Tashkent (UTC+5).
    expect(tashkentDay(new Date('2026-12-31T20:30:00Z'))).toBe('2027-01-01');
    expect(tashkentDay(new Date('2026-12-31T18:59:00Z'))).toBe('2026-12-31');
  });

  it('keeps names short and plain, and fills every line of the message', () => {
    expect(shortName('  Gayrat   Jon ')).toBe('Gayrat Jon');
    expect(shortName('x'.repeat(50))).toHaveLength(32);
    expect(shortName(undefined)).toBe('🙂');
    for (const locale of BOT_LOCALES) {
      const text = bashoratText(locale, 'Ali', { main: 0, month: 4, word: 1 });
      expect(text).toContain('Ali');
      expect(text).toContain(BASHORAT_LINES[locale].main[0]);
      expect(text).toContain(BASHORAT_LINES[locale].months[4]);
      expect(text).toContain(BASHORAT_LINES[locale].words[1]);
      expect(text).not.toMatch(/\{\w+\}/);
      expect(text.length).toBeLessThan(600);
    }
  });
});
