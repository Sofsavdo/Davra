import { describe, expect, it } from 'vitest';
import { cleanText, filterText } from './text-filter';

const name = { maxLength: 32 };

describe('filterText', () => {
  it.each([
    'Ali',
    'Gulnoza',
    'O‘g‘iloy',
    'Шахзода',
    'Дилшод',
    'Anna-Maria',
    'Sasha 😊',
    'Sikandar',
    'Blazer',
  ])('accepts the normal name %s', (value) => {
    expect(filterText(value, name)).toEqual({ ok: true, text: value });
  });

  it.each([
    ['fuck you', 'en'],
    ['FuUuCk', 'en with repeats'],
    ['сука', 'ru cyrillic'],
    ['suka', 'ru latin'],
    ['пиздец', 'ru stem'],
    ['p1zd@', 'look-alikes'],
    ['jalab', 'uz latin'],
    ['жалаб', 'uz cyrillic'],
    ['qanjiq', 'uz'],
    ['қанжиқ', 'uz cyrillic with қ'],
  ])('rejects profanity: %s (%s)', (value) => {
    expect(filterText(value, name)).toEqual({ ok: false, reasons: ['profanity'] });
  });

  it('rejects links and usernames', () => {
    for (const v of ['visit t.me/spam', 'https://x.io', 'write @spammer_bot', 'shop.uz']) {
      expect(filterText(v, { maxLength: 100 })).toMatchObject({ ok: false, reasons: ['link'] });
    }
  });

  it('rejects phone numbers', () => {
    for (const v of ['+998 90 123 45 67', 'call 901234567', '(90) 123-45-67']) {
      expect(filterText(v, { maxLength: 100 })).toMatchObject({
        ok: false,
        reasons: expect.arrayContaining(['phone']),
      });
    }
  });

  it('rejects empty and too long text', () => {
    expect(filterText('   ', name)).toEqual({ ok: false, reasons: ['empty'] });
    expect(filterText('a'.repeat(33), name)).toEqual({ ok: false, reasons: ['too_long'] });
  });

  it('cleans control characters and whitespace', () => {
    expect(cleanText('  Ali​\n  Valiyev  ')).toBe('Ali Valiyev');
  });
});
