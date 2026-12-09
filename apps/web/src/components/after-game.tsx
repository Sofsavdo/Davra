'use client';

import { ChevronRight, Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { useGameEnabled } from '@/lib/queries';
import { GameIcon, type GameLook } from './game-icon';

type Next = 'blitz' | 'wordTop' | 'memory' | 'iq' | 'predictions';

const CYCLE: { key: Next; href: string }[] = [
  { key: 'blitz', href: '/blitz' },
  { key: 'wordTop', href: '/word-top' },
  { key: 'memory', href: '/memory' },
  { key: 'iq', href: '/iq' },
  { key: 'predictions', href: '/predictions' },
];

/**
 * The two ways a finished round keeps people going (virality and discovery): "make your own test"
 * (the loop that brings friends in) and the next game in a fixed cycle, skipping what is switched off.
 */
export function AfterGame({ current }: { current: Next | 'daily' }) {
  const t = useTranslations('afterGame');
  const tp = useTranslations('play.names');
  const enabled = useGameEnabled();
  const start = CYCLE.findIndex((g) => g.key === current);
  const next = [...CYCLE.slice(start + 1), ...CYCLE.slice(0, Math.max(start, 0))].find(
    (g) => g.key !== current && enabled(g.key),
  );
  return (
    <div className="stack after-game" data-testid="after-game">
      <Link className="card after-test" href="/create" data-testid="after-create">
        <span className="task-icon ig" aria-hidden="true">
          <Heart size={18} />
        </span>
        <span className="tasks-teaser-text">
          <b>{t('title')}</b>
          <span className="hint">{t('text')}</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </Link>
      {next && (
        <Link className="card after-next" href={next.href} data-testid="after-next">
          <GameIcon look={next.key as GameLook} size="md" />
          <span className="tasks-teaser-text">
            <b>{tp(next.key)}</b>
            <span className="hint">{t('next')}</span>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
