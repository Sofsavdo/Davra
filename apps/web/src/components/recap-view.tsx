'use client';

import { pickName } from '@/lib/names';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { cardsApi } from '@/lib/cards';
import { type Recap, seasonsApi } from '@/lib/seasons';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

/** Season-end recap (TZ 2.3): the numbers come from the server's journals, never from the client. */
export function RecapView({ code }: { code: string }) {
  const t = useTranslations('season');
  const locale = useLocale();
  const { status } = useSession();
  const [recap, setRecap] = useState<Recap | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cardId, setCardId] = useState<string | null>(null);

  useEffect(() => {
    if (status !== 'signed-in') return;
    let alive = true;
    seasonsApi.recap(code).then(
      (r) => alive && setRecap(r),
      (e) => alive && setError(e),
    );
    return () => {
      alive = false;
    };
  }, [status, code]);

  if (status === 'loading')
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  if (status !== 'signed-in') {
    return (
      <div className="stack">
        <h1>{t('recapTitle')}</h1>
        <p>{t('needName')}</p>
        <Link className="button primary" href="/start">
          {t('signIn')}
        </Link>
      </div>
    );
  }
  if (!recap)
    return error ? (
      <ErrorText error={error} />
    ) : (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );

  const name = pickName(recap.season.names, locale);
  const makeCard = async () => {
    try {
      const card = await cardsApi.create({ templateCode: 'recap_default', seasonCode: code });
      setCardId(card.publicId);
    } catch (e) {
      setError(e);
    }
  };

  return (
    <div className="stack" data-testid="recap">
      <h1>{t('recapHeading', { name })}</h1>
      <ul className="stack">
        <li data-testid="recap-friends">{t('friends', { count: recap.friendsAnswered })}</li>
        {recap.bestFriend && (
          <li data-testid="recap-best">{t('bestFriend', { name: recap.bestFriend })}</li>
        )}
        <li>{t('letters', { count: recap.lettersReceived })}</li>
        <li>{t('plays', { count: recap.plays })}</li>
        <li data-testid="recap-xp">{t('xp', { count: recap.xp })}</li>
      </ul>
      {cardId ? (
        <Link className="button primary" href={`/c/${cardId}`} data-testid="recap-card-link">
          {t('openCard')}
        </Link>
      ) : (
        <button className="button primary" onClick={makeCard} data-testid="recap-make-card">
          {t('makeCard')}
        </button>
      )}
      {error ? <ErrorText error={error} /> : null}
    </div>
  );
}
