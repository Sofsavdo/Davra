import { api } from './api';

export interface CardStyle {
  from: string;
  to: string;
  accent: string;
  emoji: string;
}

export interface CardTemplate {
  code: string;
  kind: 'greeting' | 'result';
  names: Record<string, string>;
  style: CardStyle;
  state: 'open' | 'locked';
  requirement: { type: string; need: number; have: number; url?: string } | null;
}

export interface PublicCard {
  publicId: string;
  kind: 'greeting' | 'result';
  lang: string;
  authorName: string;
  name: string | null;
  wish: string | null;
  game: string | null;
  score: number | null;
  style: CardStyle;
}

export const cardsApi = {
  templates: (kind: string) => api<CardTemplate[]>('GET', `/cards/templates?kind=${kind}`),
  create: (body: { templateCode: string; name?: string; wish?: string; sessionId?: string }) =>
    api<PublicCard>('POST', '/cards', body),
  visit: (code: string) => api<{ url: string }>('POST', `/cards/templates/${code}/visit`),
};

export function cardWebLink(origin: string, id: string, ref: string | undefined, src: string) {
  const url = new URL(`/c/${id}`, origin);
  if (ref) url.searchParams.set('ref', ref);
  url.searchParams.set('src', src);
  return url.toString();
}
