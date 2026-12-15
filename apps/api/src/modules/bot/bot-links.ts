import { botShareLink, type SharePayload } from '@davra/shared';

export interface BotLinkConfig {
  botUsername: string;
  miniAppName: string;
  webBaseUrl: string;
  /** The bot has a Main Mini App in BotFather (`getMe.has_main_web_app`); read at start-up. */
  mainApp: boolean;
}

/**
 * Link into the product, always on the bot's address (TZ 3.2). With the Main Mini App switched on,
 * `?startapp=` opens the app straight on the shared object; without it, `?start=` opens the bot
 * chat, which answers with a button that opens the object with `ref` and `src`.
 */
export function miniAppLink(cfg: BotLinkConfig, payload?: SharePayload): string {
  if (payload) return botShareLink(cfg.botUsername, payload, cfg.mainApp);
  if (cfg.mainApp) return `https://t.me/${cfg.botUsername}?startapp`;
  return `https://t.me/${cfg.botUsername}/${cfg.miniAppName}`;
}

/** "Add the bot to a group" link (TZ 3.3): Telegram then sends `/start <param>` in that group. */
export function addToGroupLink(
  cfg: BotLinkConfig,
  param: 'challenge' | 'bashorat' | 'quiz' = 'challenge',
): string {
  return `https://t.me/${cfg.botUsername}?startgroup=${param}`;
}

/** "Make the bot a channel admin" link (TZ 2.1): only the rights a channel post needs. */
export function addToChannelLink(cfg: BotLinkConfig): string {
  return `https://t.me/${cfg.botUsername}?startchannel&admin=post_messages+edit_messages`;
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

export type BotImage = 'welcome' | 'banner' | 'letter' | 'avatar';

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
