/**
 * Regions for the "Regions contest" (TZ 2.1, 2.3): 14 administrative units of Uzbekistan
 * (ISO 3166-2:UZ codes) plus `ABROAD`. Display names live in translation files, not here.
 */
export const REGION_CODES = [
  'TK', // Tashkent city
  'TO', // Tashkent region
  'AN', // Andijan
  'BU', // Bukhara
  'FA', // Fergana
  'JI', // Jizzakh
  'XO', // Khorezm
  'NG', // Namangan
  'NW', // Navoiy
  'QA', // Kashkadarya
  'QR', // Karakalpakstan
  'SA', // Samarkand
  'SI', // Syrdarya
  'SU', // Surkhandarya
  'ABROAD',
] as const;
export type RegionCode = (typeof REGION_CODES)[number];

export function isRegionCode(value: unknown): value is RegionCode {
  return typeof value === 'string' && (REGION_CODES as readonly string[]).includes(value);
}
