// Which generated art a card template uses (TZ 4.3). Shared by the Satori cards (assets/cards/*.jpg)
// and the card-maker thumbnails (public/art/cards/*.webp), so both always show the same picture.

/** Template codes that have their own generated art; everything else falls back by kind. */
const TEMPLATE_ART = new Set([
  'g_blue',
  'g_sunset',
  'g_green',
  'g_rose',
  'g_gold',
  'g_silver',
  'g_royal',
  'g_diamond',
  'g_flame',
  'g_birthday',
  'g_new_year',
  'g_new_year_star',
  'g_navruz',
  'g_navruz_table',
  'recap_default',
]);

export function artName(templateCode: string | undefined, kind: string): string {
  if (templateCode && TEMPLATE_ART.has(templateCode)) return templateCode;
  if (kind === 'recap') return 'recap_default';
  if (kind === 'greeting') return 'g_blue';
  return 'result';
}

/** The template's thumbnail in the card maker. */
export const cardThumb = (templateCode: string, kind: string) =>
  `/art/cards/${artName(templateCode, kind)}.webp`;

/** Every thumbnail the card maker can show (both tabs), for preloading. */
export const ALL_CARD_THUMBS = [...TEMPLATE_ART, 'result'].map((name) => `/art/cards/${name}.webp`);
