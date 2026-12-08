'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useSession } from './session-provider';

interface Tile {
  key: string;
  href: string;
  icon: string;
  testid: string;
  verified?: boolean;
}

const SECTIONS: { key: 'quick' | 'friends' | 'contest'; tiles: Tile[] }[] = [
  {
    key: 'quick',
    tiles: [
      { key: 'daily', href: '/daily', icon: '⚡', testid: 'daily-link' },
      { key: 'blitz', href: '/blitz', icon: '⏱️', testid: 'blitz-link' },
      { key: 'wordTop', href: '/word-top', icon: '🔤', testid: 'wordtop-link' },
      { key: 'reaction', href: '/reaction', icon: '🎯', testid: 'reaction-link' },
      { key: 'memory', href: '/memory', icon: '🃏', testid: 'memory-link' },
      { key: 'predictions', href: '/predictions', icon: '🔮', testid: 'predictions-link' },
    ],
  },
  {
    key: 'friends',
    tiles: [
      { key: 'rooms', href: '/room', icon: '🎥', testid: 'room-link' },
      { key: 'letters', href: '/letters', icon: '💌', testid: 'letters-link' },
      { key: 'cards', href: '/cards', icon: '🖼️', testid: 'cards-link' },
    ],
  },
  {
    key: 'contest',
    tiles: [
      { key: 'regions', href: '/regions', icon: '🗺️', testid: 'regions-link' },
      { key: 'progress', href: '/progress', icon: '🏅', testid: 'progress-link' },
      { key: 'prizes', href: '/prizes', icon: '🎁', testid: 'prizes-link', verified: true },
      { key: 'externalGames', href: '/games', icon: '🎮', testid: 'games-link' },
    ],
  },
];

/** All games and extras live here, grouped, so the home screen stays about "me and my friends". */
export function PlayHub() {
  const t = useTranslations('play');
  const th = useTranslations('home');
  const { me } = useSession();
  return (
    <main className="page wide" data-testid="play-hub">
      <h1>{t('title')}</h1>
      {SECTIONS.map((section) => (
        <section key={section.key} className="stack">
          <h2>{t(section.key)}</h2>
          <ul className="game-grid">
            {section.tiles
              .filter((g) => !g.verified || me?.isTelegramVerified)
              .map((g) => (
                <li key={g.key}>
                  <Link className="game-card" href={g.href} data-testid={g.testid}>
                    <span className="icon" aria-hidden="true">
                      {g.icon}
                    </span>
                    {th(g.key as never)}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
