import { api } from './api';

export interface SeasonSkin {
  from: string;
  to: string;
  accent: string;
  elements: string[];
}

export interface Season {
  code: string;
  names: Record<string, string>;
  skin: SeasonSkin | null;
  heroGame: string | null;
  startsAt: string;
  endsAt: string;
}

export interface Recap {
  season: { code: string; names: Record<string, string>; startsAt: string; endsAt: string };
  friendsAnswered: number;
  bestFriend: string | null;
  lettersReceived: number;
  plays: number;
  xp: number;
}

/** Where the hero mechanic of a season lives (TZ 2.3). */
export const HERO_ROUTES: Record<string, string> = {
  biz: '/create',
  blitz: '/blitz',
  word_top: '/word-top',
  letters: '/letters',
  daily: '/daily',
  cards: '/cards',
};

export const seasonsApi = {
  current: () => api<{ season: Season | null }>('GET', '/seasons/current'),
  recap: (code: string) => api<Recap>('GET', `/seasons/${encodeURIComponent(code)}/recap`),
};
