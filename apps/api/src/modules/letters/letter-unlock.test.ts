import { describe, expect, it } from 'vitest';
import {
  type BoxRule,
  isOpen,
  nextBirthday,
  nextLetterDay,
  nextSundayNine,
  opensAtFor,
  revealedWords,
} from './letter-unlock';

const box = (patch: Partial<BoxRule>): BoxRule => ({
  unlockRule: 'weekly',
  unlockAt: null,
  birthdayMonth: null,
  birthdayDay: null,
  ...patch,
});

describe('letter unlock rules (TZ 4.2, Tashkent UTC+5)', () => {
  it('opens weekly letters on the next Sunday at 21:00 local', () => {
    // Wed 2026-12-09 12:00 UTC → Sunday 2026-12-13 21:00 Tashkent = 16:00 UTC.
    expect(nextSundayNine(new Date('2026-12-09T12:00:00Z')).toISOString()).toBe(
      '2026-12-13T16:00:00.000Z',
    );
    // Sunday 20:59 local → the same evening; 21:00 exactly → the following week.
    expect(nextSundayNine(new Date('2026-12-13T15:59:00Z')).toISOString()).toBe(
      '2026-12-13T16:00:00.000Z',
    );
    expect(nextSundayNine(new Date('2026-12-13T16:00:00Z')).toISOString()).toBe(
      '2026-12-20T16:00:00.000Z',
    );
    // Sunday 02:00 UTC is already 07:00 Sunday in Tashkent.
    expect(nextSundayNine(new Date('2026-12-13T02:00:00Z')).toISOString()).toBe(
      '2026-12-13T16:00:00.000Z',
    );
  });

  it('opens birthday letters at local midnight, rolling to next year when it has passed', () => {
    expect(nextBirthday(3, 21, new Date('2027-01-10T00:00:00Z')).toISOString()).toBe(
      '2027-03-20T19:00:00.000Z',
    );
    expect(nextBirthday(1, 5, new Date('2027-01-10T00:00:00Z')).toISOString()).toBe(
      '2028-01-04T19:00:00.000Z',
    );
    // 29 February falls back to 1 March in a non-leap year.
    expect(nextBirthday(2, 29, new Date('2027-01-10T00:00:00Z')).toISOString()).toBe(
      '2027-02-28T19:00:00.000Z',
    );
  });

  it('computes opensAt per rule', () => {
    const created = new Date('2026-12-09T12:00:00Z');
    expect(
      opensAtFor(
        box({ unlockRule: 'date', unlockAt: new Date('2027-03-20T19:00:00Z') }),
        created,
      )?.toISOString(),
    ).toBe('2027-03-20T19:00:00.000Z');
    expect(opensAtFor(box({ unlockRule: 'friends' }), created)).toBeNull();
    expect(opensAtFor(box({ unlockRule: 'birthday' }), created)).toBeNull();
  });

  it('opens by time, or by 3 distinct friends', () => {
    const now = new Date('2026-12-14T00:00:00Z');
    const weekly = box({});
    expect(isOpen(weekly, { opensAt: new Date('2026-12-13T16:00:00Z') }, 0, now)).toBe(true);
    expect(isOpen(weekly, { opensAt: new Date('2026-12-20T16:00:00Z') }, 99, now)).toBe(false);
    const friends = box({ unlockRule: 'friends' });
    expect(isOpen(friends, { opensAt: null }, 2, now)).toBe(false);
    expect(isOpen(friends, { opensAt: null }, 3, now)).toBe(true);
  });
});

describe('daily word reveal (TZ 4.2, Q6)', () => {
  const created = new Date('2026-12-01T10:00:00Z');
  const body = 'Sen eng yaxshi do‘stsan! :) 100%';
  const at = (days: number) => new Date(created.getTime() + days * 86_400_000 + 1000);

  it('reveals nothing on the first day and one more word each day', () => {
    const count = (days: number) =>
      revealedWords('letter-1', body, created, at(days)).filter(
        (w) => w !== null && /[\p{L}\p{N}]/u.test(w),
      ).length;
    expect([0, 1, 2, 3].map(count)).toEqual([0, 1, 2, 3]);
  });

  it('opens a word at Tashkent midnight, not 24 hours after the letter arrived', () => {
    // Written 21:00 Tashkent on 1 Dec; at 02:00 Tashkent on 2 Dec (only 5 hours later) one word is open.
    const evening = new Date('2026-12-01T16:00:00Z');
    const open = (now: string) =>
      revealedWords('letter-1', body, evening, new Date(now)).filter(
        (w) => w !== null && /[\p{L}\p{N}]/u.test(w),
      ).length;
    expect(open('2026-12-01T18:59:00Z')).toBe(0); // 23:59 the same Tashkent day
    expect(open('2026-12-01T19:00:00Z')).toBe(1); // 00:00 next Tashkent day
    expect(open('2026-12-02T19:00:00Z')).toBe(2);
  });

  it('keeps punctuation-only tokens visible and never reveals past the last word', () => {
    const all = revealedWords('letter-1', body, created, at(30));
    expect(all.join(' ')).toBe(body);
    expect(revealedWords('letter-1', body, created, at(0)).includes(':)')).toBe(true);
  });

  it('is stable for a letter and differs between letters', () => {
    const a = revealedWords('letter-1', body, created, at(2));
    expect(revealedWords('letter-1', body, created, at(2))).toEqual(a);
    expect(revealedWords('letter-2', body, created, at(2))).not.toEqual(a);
  });

  it('reveals earlier words again on later days (reveals only grow)', () => {
    const day2 = revealedWords('letter-1', body, created, at(2));
    const day3 = revealedWords('letter-1', body, created, at(3));
    day2.forEach((w, i) => w !== null && expect(day3[i]).toBe(w));
  });
});

describe('letter day (app-wide schedule)', () => {
  it('opens every letter together on Sunday 21:00 Tashkent', () => {
    // Wednesday 2026-12-09 -> Sunday 2026-12-13 21:00 Tashkent (16:00 UTC)
    expect(nextLetterDay(new Date('2026-12-09T12:00:00Z'), 1).toISOString()).toBe(
      '2026-12-13T16:00:00.000Z',
    );
    // exactly at the moment -> the following one
    expect(nextLetterDay(new Date('2026-12-13T16:00:00Z'), 1).toISOString()).toBe(
      '2026-12-20T16:00:00.000Z',
    );
  });

  it('every two or four weeks shares one anchor, so all boxes agree', () => {
    const a = nextLetterDay(new Date('2026-12-09T12:00:00Z'), 2);
    const b = nextLetterDay(new Date('2026-12-15T12:00:00Z'), 2);
    expect(a.getTime()).toBe(b.getTime());
    expect(new Date(a.getTime() + 5 * 3600_000).getUTCDay()).toBe(0);
    const m = nextLetterDay(new Date('2026-12-09T12:00:00Z'), 4);
    expect((m.getTime() - Date.UTC(2026, 0, 4, 16)) % (28 * 86_400_000)).toBe(0);
  });

  it('a letter with a fixed opening time ignores the legacy friends rule', () => {
    const friends = {
      unlockRule: 'friends' as const,
      unlockAt: null,
      birthdayMonth: null,
      birthdayDay: null,
    };
    const now = new Date('2026-12-10T00:00:00Z');
    expect(isOpen(friends, { opensAt: new Date('2026-12-13T16:00:00Z') }, 9, now)).toBe(false);
  });
});
