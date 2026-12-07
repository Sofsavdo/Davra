import { describe, expect, it } from 'vitest';
import { quote } from './pricing';

const start = new Date('2027-01-01T00:00:00Z');
const week = new Date('2027-01-08T00:00:00Z');

describe('quote', () => {
  it('bills per started thousand', () => {
    const rule = { unit: 'per_1000', unitPriceUzs: 5000, minQuantity: 1000 } as const;
    expect(quote(rule, 1000, start, week)).toMatchObject({ ok: true, priceUzs: 5000 });
    expect(quote(rule, 2500, start, week)).toMatchObject({ ok: true, priceUzs: 15000 });
    expect(quote(rule, 999, start, week)).toEqual({ ok: false, reason: 'below_minimum' });
  });

  it('bills per action and per day', () => {
    expect(
      quote({ unit: 'per_action', unitPriceUzs: 800, minQuantity: 10 }, 100, start, week),
    ).toMatchObject({ priceUzs: 80000 });
    expect(
      quote({ unit: 'per_day', unitPriceUzs: 100000, minQuantity: 3 }, 1, start, week),
    ).toMatchObject({ priceUzs: 700000, quantity: 7 });
  });

  it('charges a fixed price once and rejects an empty period', () => {
    expect(
      quote({ unit: 'fixed', unitPriceUzs: 9_000_000, minQuantity: 1 }, 1, start, week),
    ).toMatchObject({ priceUzs: 9_000_000 });
    expect(quote({ unit: 'fixed', unitPriceUzs: 1, minQuantity: 1 }, 1, week, start)).toEqual({
      ok: false,
      reason: 'bad_period',
    });
  });
});
