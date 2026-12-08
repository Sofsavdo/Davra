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
