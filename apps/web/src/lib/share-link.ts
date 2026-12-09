import { botShareLink, encodeStartParam, type SharePayload, type ShareSource } from '@davra/shared';
import { api } from './api';

/** Which bot address share links use (TZ 3.2); read once from `/share/config`. */
interface ShareConfig {
  bot: string;
  mainApp: boolean;
}

let config: ShareConfig = {
  bot: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? 'Davra_robot',
  mainApp: false,
};
let loading: Promise<void> | null = null;

/** Called once at start-up; until it answers, links use `?start=` (always works). */
export function loadShareConfig(): Promise<void> {
  loading ??= api<ShareConfig>('GET', '/share/config').then(
    (c) => {
      if (c?.bot) config = c;
    },
    () => {
      loading = null;
    },
  );
  return loading;
}

/**
 * Every share goes out on the bot's address, not the web domain: `t.me/<bot>?startapp=` (one tap,
 * Main Mini App on) or `?start=` (bot chat with an open button). Both keep `ref` and `src`.
 */
export function botLink(
  kind: SharePayload['kind'],
  objectId: string,
  ref: string | undefined,
  src: ShareSource,
): string {
  return botShareLink(
    config.bot,
    { kind, objectId, refUserId: ref || undefined, src },
    config.mainApp,
  );
}

/**
 * Short web link (`<site>/s/<payload>`) for Instagram, where many friends have no Telegram open:
 * it plays in the browser, guest-first, like a quiz link, and keeps `ref` and `src` (TZ 2.2).
 */
export function shortWebLink(
  kind: SharePayload['kind'],
  objectId: string,
  ref: string | undefined,
  src: ShareSource,
  lang?: string,
): string {
  const code = encodeStartParam({ kind, objectId, refUserId: ref || undefined, src });
  // The test opens in its own language (Uzbek has no prefix).
  const prefix = lang === 'ru' || lang === 'en' ? `/${lang}` : '';
  return new URL(`${prefix}/s/${code}`, window.location.origin).toString();
}

/** The message a share carries: the invitation first, the link below it (a link first hides the text). */
export function shareMessage(link: string, text: string): string {
  return `${text}\n\n${link}`;
}

/**
 * Telegram's share screen. Telegram puts `url` before `text`, which buries the invitation under the
 * link preview, so the whole message (invitation, then link) goes in `url` and `text` stays empty.
 */
export function telegramShareUrl(link: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(shareMessage(link, text))}`;
}

/** "Add the bot to a group": Telegram then sends `/start challenge` there and a challenge begins. */
export function addToGroupLink(): string {
  return `https://t.me/${config.bot}?startgroup=challenge`;
}

/** "Make the bot a channel admin", with only the rights a channel post needs (TZ 2.1). */
export function addToChannelLink(): string {
  return `https://t.me/${config.bot}?startchannel&admin=post_messages+edit_messages`;
}

/** The bot's `@username`: a mention in a story caption is tappable even where a link is not. */
export function botMention(): string {
  return `@${config.bot}`;
}
