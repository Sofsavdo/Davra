'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';

interface GameRow {
  code: string;
  title: string;
}

/** Partner games catalogue (TZ 4.8); empty until an admin switches a licensed game on. */
export function ExternalGamesList() {
  const t = useTranslations('externalGames');
  const locale = useLocale();
  const [games, setGames] = useState<GameRow[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    api<GameRow[]>('GET', `/external-games?lang=${locale}`).then(
      (g) => !cancelled && setGames(g),
      (e) => !cancelled && setError(e),
    );
    return () => {
      cancelled = true;
    };
  }, [locale]);

  if (!games && !error)
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  return (
    <div className="stack" data-testid="external-games">
      <h1>{t('title')}</h1>
      <ErrorText error={error} />
      {games?.length === 0 && <p className="hint">{t('empty')}</p>}
      {games?.map((g) => (
        <Link key={g.code} className="button secondary" href={`/games/${g.code}`}>
          {g.title}
        </Link>
      ))}
    </div>
  );
}
