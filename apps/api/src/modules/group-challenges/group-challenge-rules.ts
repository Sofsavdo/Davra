import { type BotLocale, botText } from '../bot/bot.messages';

export const CHALLENGE_GAMES = ['blitz', 'word_top'] as const;
export const DEFAULT_HOURS = 24;
export const MAX_HOURS = 168;
export const TOP_SHOWN = 10;
/** Plays per member per challenge; the best score counts (TODO(TZ 4.5): TZ is silent). */
export const MAX_ATTEMPTS = 3;

export interface ParsedCommand {
  game: (typeof CHALLENGE_GAMES)[number];
  hours: number;
}

/** `/challenge`, `/challenge words`, `/challenge blitz 48`: the word "words"/"word_top" picks SO'Z TOP. */
export function parseChallengeArgs(args: string): ParsedCommand | null {
  let game: ParsedCommand['game'] = 'blitz';
  let hours = DEFAULT_HOURS;
  for (const token of args.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (token === 'blitz') game = 'blitz';
    else if (token === 'words' || token === 'word_top' || token === 'soztop') game = 'word_top';
    else if (/^\d{1,3}$/.test(token)) hours = Number(token);
    else return null;
  }
  if (hours < 1 || hours > MAX_HOURS) return null;
  return { game, hours };
}

/** Start parameters of the pinned round: a general BLITZ in the group's language, or letters. */
export function defaultParams(game: ParsedCommand['game'], lang: string): Record<string, unknown> {
  return game === 'blitz' ? { category: 'general', lang } : { mode: 'letters', lang };
}

export interface Entry {
  userId: string;
  name: string;
  score: number;
  at: Date;
}

/** Best score first, ties by who finished first. */
export function rank(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => b.score - a.score || a.at.getTime() - b.at.getTime());
}

export interface CardState {
  game: string;
  endsAt: Date;
  players: number;
  top: { name: string; score: number }[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Plain text (names are user text): title, deadline, player count and the top 10. */
export function renderCard(locale: BotLocale, s: CardState, final = false): string {
  const e = s.endsAt;
  const until = `${pad(e.getUTCDate())}.${pad(e.getUTCMonth() + 1)} ${pad((e.getUTCHours() + 5) % 24)}:${pad(e.getUTCMinutes())}`;
  const lines = [
    botText(locale, final ? 'groupChallengeFinalTitle' : 'groupChallengeTitle', {
      game: botText(locale, s.game === 'word_top' ? 'gameWordTop' : 'gameBlitz'),
    }),
  ];
  if (!final) lines.push(botText(locale, 'groupChallengeUntil', { until }));
  lines.push(botText(locale, 'groupChallengePlayers', { count: s.players }));
  if (s.top.length > 0) {
    lines.push('');
    s.top.slice(0, TOP_SHOWN).forEach((t, i) => lines.push(`${i + 1}. ${t.name} — ${t.score}`));
  }
  return lines.join('\n');
}
