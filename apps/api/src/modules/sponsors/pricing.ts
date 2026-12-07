import { type CampaignFormat, type PriceUnit } from '../../generated/prisma/client';

export const DAY_MS = 86_400_000;

/** Formats a sponsor may order from the cabinet; the web network is filled in by the platform. */
export const ORDERABLE_FORMATS: CampaignFormat[] = [
  'channel_gate',
  'broadcast',
  'sponsor_unlock',
  'ad_slot',
  'branded_test',
  'branded_skin',
  'result_card',
  'region_sponsorship',
  'prize_campaign',
];

export interface PriceRule {
  unit: PriceUnit;
  unitPriceUzs: number;
  minQuantity: number;
}

export type PriceResult =
  | { ok: true; priceUzs: number; quantity: number }
  | { ok: false; reason: 'below_minimum' | 'bad_period' };

/**
 * Price from the admin price list (TZ 5). `quantity` is impressions, delivered messages or actions
 * (per_1000 is billed per started thousand); per_day derives the quantity from the period; fixed is
 * a flat price. All amounts are integer UZS.
 */
export function quote(
  rule: PriceRule,
  quantity: number,
  startsAt: Date,
  endsAt: Date,
): PriceResult {
  const span = endsAt.getTime() - startsAt.getTime();
  if (!(span > 0)) return { ok: false, reason: 'bad_period' };
  switch (rule.unit) {
    case 'fixed':
      return { ok: true, priceUzs: rule.unitPriceUzs, quantity: Math.max(quantity, 1) };
    case 'per_day': {
      const days = Math.ceil(span / DAY_MS);
      if (days < rule.minQuantity) return { ok: false, reason: 'below_minimum' };
      return { ok: true, priceUzs: days * rule.unitPriceUzs, quantity: days };
    }
    case 'per_1000':
      if (quantity < rule.minQuantity) return { ok: false, reason: 'below_minimum' };
      return {
        ok: true,
        priceUzs: Math.ceil(quantity / 1000) * rule.unitPriceUzs,
        quantity,
      };
    case 'per_action':
      if (quantity < rule.minQuantity) return { ok: false, reason: 'below_minimum' };
      return { ok: true, priceUzs: quantity * rule.unitPriceUzs, quantity };
  }
}
