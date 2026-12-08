import { type BotLinkConfig, webAppUrl } from '../bot/bot-links';
import { type BotLocale, botText, localizedPath } from '../bot/bot.messages';

export interface RenderedMessage {
  text: string;
  button?: { text: string; url: string };
}

/** Turns a stored notification into bot text in the user's language. Payload values are plain text. */
export function renderNotification(
  kind: string,
  payload: Record<string, unknown>,
  locale: BotLocale,
  links: BotLinkConfig,
): RenderedMessage | null {
  const str = (key: string) => String(payload[key] ?? '');
  switch (kind) {
    case 'quiz_answer':
      return {
        text: botText(locale, 'quizAnswer', {
          friend: str('friendName'),
          score: str('score'),
          total: str('total'),
        }),
        button: {
          text: botText(locale, 'viewResults'),
          url: webAppUrl(links, localizedPath(locale, `/q/${str('publicId')}`)),
        },
      };
    case 'quiz_digest':
      return {
        text: botText(locale, 'quizDigest', { count: str('count') }),
        button: {
          text: botText(locale, 'viewResults'),
          url: webAppUrl(links, localizedPath(locale, '/')),
        },
      };
    case 'letter_word':
      return {
        text: botText(locale, 'letterWord'),
        button: {
          text: botText(locale, 'openLetters'),
          url: webAppUrl(links, localizedPath(locale, '/letters')),
        },
      };
    case 'duel_result':
      return {
        text: botText(locale, 'duelResult', { name: str('opponent') }),
        button: {
          text: botText(locale, 'openDuel'),
          url: webAppUrl(links, localizedPath(locale, `/d/${str('duelId')}`)),
        },
      };
    case 'duel_rematch':
      return {
        text: botText(locale, 'duelRematch', { name: str('from') }),
        button: {
          text: botText(locale, 'openDuel'),
          url: webAppUrl(links, localizedPath(locale, `/d/${str('duelId')}`)),
        },
      };
    case 'prize_won':
      return {
        text: botText(locale, 'prizeWon', { prize: str('prizeName'), days: str('claimDays') }),
        button: {
          text: botText(locale, 'openPrizes'),
          url: webAppUrl(links, localizedPath(locale, '/prizes')),
        },
      };
    case 'prize_expiring':
      return {
        text: botText(locale, 'prizeExpiring', { prize: str('prizeName'), days: str('days') }),
        button: {
          text: botText(locale, 'openPrizes'),
          url: webAppUrl(links, localizedPath(locale, '/prizes')),
        },
      };
    default:
      return null;
  }
}
