import { describe, expect, it } from 'vitest';
import { BOT_MESSAGES, botLocale, botText, localizedPath } from './bot.messages';

describe('bot messages', () => {
  it('has the same keys and placeholders in uz, ru and en', () => {
    const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of Object.keys(BOT_MESSAGES.uz) as (keyof typeof BOT_MESSAGES.uz)[]) {
      for (const locale of ['ru', 'en'] as const) {
        expect(BOT_MESSAGES[locale][key], `${locale}.${key}`).toBeTruthy();
        expect(placeholders(BOT_MESSAGES[locale][key]), `${locale}.${key}`).toEqual(
          placeholders(BOT_MESSAGES.uz[key]),
        );
      }
    }
  });

  it('falls back to Uzbek and fills placeholders as plain text', () => {
    expect(botLocale('ru-RU')).toBe('ru');
    expect(botLocale('de')).toBe('uz');
    expect(botLocale(undefined)).toBe('uz');
    expect(botText('en', 'quizAnswer', { friend: '<b>x</b>', score: 3, total: 10 })).toBe(
      '🏔 <b>x</b> climbed your mountain: 3/10. Who is on top? 👀',
    );
  });
});

describe('Telegram profile texts', () => {
  it('fit Telegram limits (description 512, short description 120)', () => {
    for (const locale of ['uz', 'ru', 'en'] as const) {
      expect(BOT_MESSAGES[locale].welcomeAbout.length).toBeLessThanOrEqual(512);
      expect(BOT_MESSAGES[locale].welcomeShort.length).toBeLessThanOrEqual(120);
      expect(BOT_MESSAGES[locale].menuButton.length).toBeLessThanOrEqual(16);
    }
  });
});

describe('localizedPath', () => {
  it('keeps Uzbek unprefixed and prefixes the other languages', () => {
    expect(localizedPath('uz', '/q/abc')).toBe('/q/abc');
    expect(localizedPath('ru', '/q/abc')).toBe('/ru/q/abc');
    expect(localizedPath('en', '/')).toBe('/en');
  });
});
