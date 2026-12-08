'use client';

import { REGION_CODES } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { api, meApi } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

type Board = {
  season: string;
  endsOn: string;
  board: { rank: number; region: string; points: number; players: number }[];
  mine: { region: string; rank: number } | null;
  lastWinner: { season: string; region: string; points: number } | null;
};

/** The regions contest (TZ 2.1): everybody may look, a signed-in player picks their own region. */
export function RegionsView() {
  const t = useTranslations('regions');
  const { status } = useSession();
  const [data, setData] = useState<Board | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<Board>('GET', '/regions'));
    } catch (e) {
      setError(e);
    }
  }, []);

  // The answer depends on who is looking, so wait until the session is known.
  useEffect(() => {
    if (status === 'loading') return;
    let alive = true;
    api<Board>('GET', '/regions').then(
      (d) => alive && setData(d),
      (e) => alive && setError(e),
    );
    return () => {
      alive = false;
    };
  }, [status]);

  const choose = async (regionCode: string) => {
    setError(null);
    try {
      await meApi.update({ regionCode });
      await load();
    } catch (e) {
      setError(e);
    }
  };

  if (!data) return error ? <ErrorText error={error} /> : <p aria-busy="true">{t('loading')}</p>;

  return (
    <section className="card stack" data-testid="regions">
      <h1>{t('title')}</h1>
      <p className="hint">{t('intro')}</p>
      <p className="hint">{t('season', { season: data.season, end: data.endsOn })}</p>
      {data.lastWinner && (
        <p data-testid="regions-winner">
          {t('lastWinner', {
            season: data.lastWinner.season,
            region: t(`names.${data.lastWinner.region}`),
          })}
        </p>
      )}
      <ErrorText error={error} />

      {status === 'signed-in' && (
        <label className="stack">
          <span>{t('mine')}</span>
          <select
            data-testid="region-select"
            value={data.mine?.region ?? ''}
            onChange={(e) => void choose(e.target.value)}
          >
            <option value="" disabled>
              {t('choose')}
            </option>
            {REGION_CODES.map((code) => (
              <option key={code} value={code}>
                {t(`names.${code}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {data.mine && <p data-testid="regions-mine">{t('myPlace', { rank: data.mine.rank })}</p>}

      <ol data-testid="regions-board">
        {data.board.map((r) => (
          <li key={r.region} aria-current={data.mine?.region === r.region ? 'true' : undefined}>
            {t(`names.${r.region}`)} — {t('points', { points: r.points })} ·{' '}
            {t('players', { players: r.players })}
          </li>
        ))}
      </ol>
    </section>
  );
}
