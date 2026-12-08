'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';
import { Link } from '@/i18n/navigation';
import { setRoundSwipeLock } from '@/lib/telegram';

/**
 * A running round owns the whole screen: the route art, top bar, bottom bar and footer step aside
 * (via `html[data-playing]`) and the round is laid out to fit the viewport with no page scroll.
 */
export function PlayStage({
  children,
  exitHref = '/play',
  testId,
  className = '',
}: {
  children: ReactNode;
  exitHref?: string;
  testId?: string;
  className?: string;
}) {
  const t = useTranslations('play');
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.playing = '1';
    window.scrollTo(0, 0);
    setRoundSwipeLock(true);
    return () => {
      delete root.dataset.playing;
      setRoundSwipeLock(false);
    };
  }, []);
  return (
    <div className={`play-stage ${className}`.trim()} data-testid={testId}>
      <Link className="play-exit" href={exitHref} aria-label={t('exit')} title={t('exit')}>
        <X size={20} aria-hidden="true" />
      </Link>
      {children}
    </div>
  );
}
