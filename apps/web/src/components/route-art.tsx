'use client';

import { usePathname } from '@/i18n/navigation';
import { artFor, GAME_LOOKS, type GameLook } from './game-icon';

const ROUTES: [string, GameLook][] = [
  ['/blitz', 'blitz'],
  ['/word-top', 'wordTop'],
  ['/daily', 'daily'],
  ['/room', 'rooms'],
  ['/memory', 'memory'],
  ['/predictions', 'predictions'],
  ['/regions', 'regions'],
  ['/cards', 'cards'],
  ['/games', 'externalGames'],
  ['/progress', 'progress'],
  ['/prizes', 'prizes'],
  ['/letters', 'letters'],
  ['/l/', 'letters'],
  ['/q/', 'biz'],
  ['/create', 'create'],
  ['/start', 'start'],
  ['/recover', 'recover'],
  ['/legal', 'legal'],
  ['/recap', 'recap'],
  ['/d/', 'duel'],
  ['/g/', 'group'],
  ['/c/', 'cards'],
  ['/milestone', 'milestone'],
];

/**
 * The screen's hero band (design system v2): the game's gradient, its glyph in a glass tile and a
 * mountain ridge melting into the page, so every game has its own colour but one shared shape.
 */
export function RouteArt() {
  const pathname = usePathname();
  const match = ROUTES.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix));
  if (!match) return null;
  const { Icon, tone } = GAME_LOOKS[match[1]];
  const art = artFor(match[1]);
  return (
    <div className={`route-art tone-${tone}`} aria-hidden="true">
      <span className="ra-glow" />
      <span className="ra-ring r1" />
      <span className="ra-ring r2" />
      {art ? (
        <img className="ra-art" src={art} alt="" width={96} height={96} fetchPriority="high" />
      ) : (
        <span className="ra-tile">
          <Icon size={40} strokeWidth={2.2} />
        </span>
      )}
      <svg className="ra-ridge" viewBox="0 0 400 60" preserveAspectRatio="none">
        <path d="M0 60V38l40-14 34 10 46-26 38 20 30-12 52 24 40-18 36 16 40-22 44 26v38z" />
      </svg>
    </div>
  );
}
