import { type BotImage, type BotLinkConfig, botImageUrl, webAppUrl } from '../bot/bot-links';
import { type BotLocale, botText, localizedPath } from '../bot/bot.messages';

export interface RenderedMessage {
  text: string;
  button?: { text: string; url: string };
  /** Public https picture; the message is then sent as a photo with the text as caption. */
  photo?: string;
}

/** Turns a stored notification into bot text in the user's language. Payload values are plain text. */
/**
 * Moments worth a picture: secret letters get the envelope, prizes, milestones, streak rewards and
 * league promotions the summit banner.
 */
const PICTURE: Record<string, BotImage> = {
  letter_received: 'letter',
  letter_word: 'letter',
  prize_won: 'banner',
  milestone_reached: 'banner',
  streak_reward: 'banner',
  league_promoted: 'banner',
};

export function renderNotification(
  ...args: Parameters<typeof renderPlain>
): RenderedMessage | null {
  const message = renderPlain(...args);
  const image = PICTURE[args[0]];
  if (!message || !image) return message;
  const photo = botImageUrl(args[3], image);
  return photo ? { ...message, photo } : message;
}

function renderPlain(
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
    case 'letter_received':
      return {
        text: botText(locale, 'letterReceived'),
        button: {
          text: botText(locale, 'openLetters'),
          url: webAppUrl(links, localizedPath(locale, '/letters')),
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
    case 'streak_reward':
      return {
        text: botText(locale, 'streakReward', { days: str('milestone') }),
        button: progressButton(locale, links),
      };
    case 'streak_burning':
      return {
        text: botText(locale, 'streakBurning', { days: str('streak') }),
        button: progressButton(locale, links),
      };
    case 'league_promoted':
      return {
        text: botText(locale, 'leaguePromoted', { tier: str('tier') }),
        button: progressButton(locale, links),
      };
    case 'milestone_reached':
      return {
        text: botText(locale, 'milestoneReached', { number: str('playerNumber') }),
        button: {
          text: botText(locale, 'openMilestone'),
          url: webAppUrl(links, localizedPath(locale, `/milestone/${str('publicId')}`)),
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

function progressButton(locale: BotLocale, links: BotLinkConfig) {
  return {
    text: botText(locale, 'openProgress'),
    url: webAppUrl(links, localizedPath(locale, '/progress')),
  };
}
