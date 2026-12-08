import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export { artName } from './card-art';

// Shared pieces of the Satori share cards (TZ 2.2, 4.3): the font and the generated card art.
// Art is read from `assets/cards` once per process and inlined as a data URI, so rendering never
// fetches anything over the network.

export const CARD_SIZES = {
  story: { width: 1080, height: 1920 },
  preview: { width: 1200, height: 630 },
} as const;
export type CardVariant = keyof typeof CARD_SIZES;

let font: Promise<Buffer> | null = null;
export const loadFont = () =>
  (font ??= readFile(join(process.cwd(), 'assets/fonts/Inter-Bold.otf')));

const art = new Map<string, Promise<string>>();
/** `assets/cards/<name>.jpg` as a data URI (cached). */
export function loadArt(name: string): Promise<string> {
  let hit = art.get(name);
  if (!hit) {
    hit = readFile(join(process.cwd(), 'assets/cards', `${name}.jpg`)).then(
      (b) => `data:image/jpeg;base64,${b.toString('base64')}`,
    );
    art.set(name, hit);
  }
  return hit;
}

export const CARD_HEADERS = { 'Cache-Control': 'public, max-age=300, s-maxage=86400' };

// Rendered PNGs, least recently used first. A Story over photo art is a 2-4 MB PNG and takes about
// half a second to draw, while the same card is fetched again and again (Telegram and Instagram
// link previews, every friend who opens the link). The key holds everything the card shows, so a
// changed name or question count draws a new picture. Capped by bytes to bound memory.
const RENDER_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const rendered = new Map<string, ArrayBuffer>();
let renderedBytes = 0;

export async function cachedPng(key: string, render: () => Response): Promise<Response> {
  let png = rendered.get(key);
  if (png) {
    rendered.delete(key);
  } else {
    png = await render().arrayBuffer();
    renderedBytes += png.byteLength;
  }
  rendered.set(key, png);
  for (const [oldKey, old] of rendered) {
    if (renderedBytes <= RENDER_CACHE_MAX_BYTES || oldKey === key) break;
    rendered.delete(oldKey);
    renderedBytes -= old.byteLength;
  }
  return new Response(png, { headers: { 'Content-Type': 'image/png', ...CARD_HEADERS } });
}
