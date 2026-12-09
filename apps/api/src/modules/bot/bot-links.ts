import { encodeStartParam, type SharePayload } from '@davra/shared';

export interface BotLinkConfig {
  botUsername: string;
  miniAppName: string;
  webBaseUrl: string;
}

/**
 * Link into the product. Without a payload it is the Mini App link (needs the short name from
 * BotFather). With a share payload it is the bot's `?start=` form: it works for any bot setup,
 * and the bot replies with a button that opens the shared object with `ref` and `src`. The
 * `<app>?startapp=` form opens a fresh app when the short name is missing (TZ 3.2).
 */
export function miniAppLink(cfg: BotLinkConfig, payload?: SharePayload): string {
  if (payload) return `https://t.me/${cfg.botUsername}?start=${encodeStartParam(payload)}`;
  return `https://t.me/${cfg.botUsername}/${cfg.miniAppName}`;
}

/** URL opened by a `web_app` button (private chats only); Telegram adds the signed initData. */
export function webAppUrl(
  cfg: BotLinkConfig,
  path: string,
  query: Record<string, string | undefined> = {},
): string {
  const url = new URL(path, cfg.webBaseUrl);
  for (const [k, v] of Object.entries(query)) if (v) url.searchParams.set(k, v);
  return url.toString();
}

export type BotImage = 'welcome' | 'banner' | 'avatar';

/** `welcome` has one picture per language, with the headline written on it. */

/**
 * Public https URL of a bot picture (`apps/web/public/bot`). Telegram downloads the picture itself,
 * so a local http address cannot work: then this returns null and callers send plain text.
 */
export function botImageUrl(cfg: BotLinkConfig, image: BotImage, locale?: string): string | null {
  const file = image === 'welcome' ? `welcome_${locale ?? 'uz'}` : image;
  const url = new URL(`/bot/${file}.jpg`, cfg.webBaseUrl);
  return url.protocol === 'https:' ? url.toString() : null;
}
