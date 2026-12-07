import { encodeStartParam, type SharePayload } from '@davra/shared';

export interface BotLinkConfig {
  botUsername: string;
  miniAppName: string;
  webBaseUrl: string;
}

/** Mini App link that carries the share payload (TZ 3.2): https://t.me/<bot>/<app>?startapp=... */
export function miniAppLink(cfg: BotLinkConfig, payload?: SharePayload): string {
  const base = `https://t.me/${cfg.botUsername}/${cfg.miniAppName}`;
  return payload ? `${base}?startapp=${encodeStartParam(payload)}` : base;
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
