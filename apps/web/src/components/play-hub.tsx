'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ChevronRight } from 'lucide-react';
import { AddToGroupCard } from './add-bot';
import { GameIcon, type GameLook } from './game-icon';
import { useSession } from './session-provider';
import { api } from '@/lib/api';
import { KEYS, useGameEnabled, useViewerReady } from '@/lib/queries';
import { useQuery } from '@/lib/query';

interface Tile {
  key: GameLook & TagKey;
  href: string;
  testid: string;
  verified?: boolean;
}

// keys that have a name and a tagline in messages `play.names` / `play.tags`
type TagKey =
  | 'daily'
  | 'blitz'
  | 'wordTop'
  | 'memory'
  | 'iq'
  | 'predictions'
  | 'rooms'
  | 'letters'
  | 'cards'
  | 'regions'
  | 'progress'
  | 'prizes'
  | 'tasks'
  | 'externalGames';

const SECTIONS: { key: 'quick' | 'friends' | 'contest'; tiles: Tile[] }[] = [
  {
    key: 'quick',
    tiles: [
      { key: 'blitz', href: '/blitz', testid: 'blitz-link' },
      { key: 'wordTop', href: '/word-top', testid: 'wordtop-link' },
      { key: 'iq', href: '/iq', testid: 'iq-link' },
      { key: 'memory', href: '/memory', testid: 'memory-link' },
      { key: 'predictions', href: '/predictions', testid: 'predictions-link' },
    ],
  },
  {
    key: 'friends',
    tiles: [
      { key: 'rooms', href: '/room', testid: 'room-link' },
      { key: 'letters', href: '/letters', testid: 'letters-link' },
      { key: 'cards', href: '/cards', testid: 'cards-link' },
    ],
  },
  {
    key: 'contest',
    tiles: [
      { key: 'regions', href: '/regions', testid: 'regions-link' },
      { key: 'progress', href: '/progress', testid: 'progress-link' },
      { key: 'tasks', href: '/tasks', testid: 'tasks-link' },
      { key: 'prizes', href: '/prizes', testid: 'prizes-link', verified: true },
      { key: 'externalGames', href: '/games', testid: 'games-link' },
    ],
  },
];

/** All games and extras live here, grouped, so the home screen stays about "me and my friends". */
export function PlayHub() {
  const t = useTranslations('play');
  const th = useTranslations('home');
  const { me } = useSession();
  const enabled = useGameEnabled();
  const locale = useLocale();
  // A tile for a game with nothing to play today is a dead end: TAXMIN shows only while a question is open.
  const predictions = useQuery<unknown[]>(
    `${KEYS.predictions}.${locale}`,
    () => api<unknown[]>('GET', `/predictions?lang=${locale}`),
    { enabled: useViewerReady() },
  ).data;
  const nothingToPredict = Array.isArray(predictions) && predictions.length === 0;
  return (
    <main className="page wide play-hub" data-testid="play-hub">
      <h1>{t('title')}</h1>
      <Link className="feature-card tone-sunrise" href="/daily" data-testid="daily-link">
        <GameIcon look="daily" size="lg" />
        <span className="fc-text">
          <strong>{t('names.daily')}</strong>
        </span>
        <span className="fc-go">
          {th('playNow')} <ChevronRight size={18} aria-hidden="true" />
        </span>
      </Link>
      <AddToGroupCard />
      {SECTIONS.map((section) => (
        <section key={section.key} className="stack">
          <h2>{t(section.key)}</h2>
          <ul className="game-grid">
            {section.tiles
              .filter(
                (g) =>
                  (!g.verified || me?.isTelegramVerified) &&
                  enabled(g.key) &&
                  !(g.key === 'predictions' && nothingToPredict),
              )
              .map((g) => (
                <li key={g.key}>
                  <Link className="game-card" href={g.href} data-testid={g.testid}>
                    <GameIcon look={g.key} size="xl" />
                    <span className="gc-name">{t(`names.${g.key}`)}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
