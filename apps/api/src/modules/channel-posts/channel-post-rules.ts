import { createHash } from 'node:crypto';
import { type BotLocale, botText } from '../bot/bot.messages';

/** Telegram edits of one message are spaced out (TZ 9.2: a card is edited at most once per 30 s). */
export const MIN_EDIT_INTERVAL_MS = 30_000;
/** A post stops updating after this long, so an old quiz does not keep the bot busy forever. */
export const POST_LIFETIME_MS = 30 * 86_400_000;
export const TOP_SHOWN = 3;

const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

/**
 * Accepts `@name`, `name`, `t.me/name` and `https://t.me/name`; returns `@name` or null.
 * Numeric ids and invite links are refused: the author names a public channel.
 */
export function parseChannel(input: string): string | null {
  let value = input.trim();
  value = value.replace(/^https?:\/\//i, '').replace(/^(www\.)?t\.me\//i, '');
  value = value.replace(/^@/, '').replace(/[/?#].*$/, '');
  return USERNAME_RE.test(value) ? `@${value}` : null;
}

export interface PostState {
  authorName: string;
  friends: number;
  top: { name: string; score: number }[];
  questionCount: number;
}

/** Plain text (no parse mode): names are user text and must not inject markup. */
export function renderPost(locale: BotLocale, s: PostState): string {
  const lines = [botText(locale, 'channelPostTitle', { name: s.authorName })];
  lines.push(botText(locale, 'channelPostCount', { count: s.friends }));
  if (s.top.length > 0) {
    lines.push('', botText(locale, 'channelPostTop'));
    s.top.slice(0, TOP_SHOWN).forEach((t, i) => {
      lines.push(`${i + 1}. ${t.name} — ${t.score}/${s.questionCount}`);
    });
  }
  return lines.join('\n');
}

export const contentHash = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

/** Whether an edit may be sent now: the text changed and the last edit is old enough. */
export function editDue(
  newHash: string,
  oldHash: string,
  lastEditedAt: Date | null,
  now: Date,
): boolean {
  if (newHash === oldHash) return false;
  return !lastEditedAt || now.getTime() - lastEditedAt.getTime() >= MIN_EDIT_INTERVAL_MS;
}
