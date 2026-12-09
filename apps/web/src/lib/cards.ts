import { api } from './api';

export interface CardStyle {
  from: string;
  to: string;
  accent: string;
  emoji: string;
}

export interface CardTemplate {
  code: string;
  kind: 'greeting' | 'result' | 'recap';
  names: Record<string, string>;
  style: CardStyle;
  state: 'open' | 'locked';
  requirement: { type: string; need: number; have: number; url?: string } | null;
}

export interface PublicCard {
  publicId: string;
  templateCode: string;
  kind: 'greeting' | 'result' | 'recap';
  lang: string;
  authorName: string;
  name: string | null;
  wish: string | null;
  game: string | null;
  score: number | null;
  style: CardStyle;
  stats?: {
    season: string;
    friends: number;
    bestFriend: string | null;
    letters: number;
    plays: number;
    xp: number;
  } | null;
}

export const cardsApi = {
  templates: (kind: string) => api<CardTemplate[]>('GET', `/cards/templates?kind=${kind}`),
  create: (body: {
    templateCode: string;
    name?: string;
    wish?: string;
    sessionId?: string;
    seasonCode?: string;
  }) => api<PublicCard>('POST', '/cards', body),
  visit: (code: string) => api<{ url: string }>('POST', `/cards/templates/${code}/visit`),
};

export function cardWebLink(origin: string, id: string, ref: string | undefined, src: string) {
  const url = new URL(`/c/${id}`, origin);
  if (ref) url.searchParams.set('ref', ref);
  url.searchParams.set('src', src);
  return url.toString();
}
