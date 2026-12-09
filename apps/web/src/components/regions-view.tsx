'use client';

import { REGION_CODES } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api, meApi } from '@/lib/api';
import { KEYS, useViewerReady } from '@/lib/queries';
import { fetchQuery, useQuery } from '@/lib/query';
import { ErrorText } from './error-text';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';

type Board = {
  season: string;
  endsOn: string;
  board: { rank: number; region: string; points: number; players: number }[];
  mine: { region: string; rank: number } | null;
  lastWinner: { season: string; region: string; points: number } | null;
};

const TOP = 5;

/** The regions contest (TZ 2.1): everybody may look, a signed-in player picks their own region. */
export function RegionsView() {
  const t = useTranslations('regions');
  const { status } = useSession();
  const ready = useViewerReady();
  const { data, error: loadError } = useQuery<Board>(
    KEYS.regions,
    () => api<Board>('GET', '/regions'),
    { enabled: ready },
  );
  const [error, setError] = useState<unknown>(null);

  const choose = async (regionCode: string) => {
    setError(null);
    try {
      await meApi.update({ regionCode });
      await fetchQuery(KEYS.regions, () => api<Board>('GET', '/regions'));
    } catch (e) {
      setError(e);
    }
  };

  const row = (r: Board['board'][number], i: number) => {
    const max = Math.max(1, ...(data?.board ?? []).map((x) => x.points));
    return (
      <li
        key={r.region}
        className={i < 3 && r.points > 0 ? `top top${i + 1}` : undefined}
        aria-current={data?.mine?.region === r.region ? 'true' : undefined}
      >
        <span className="rb-rank">{i + 1}</span>
        <span className="rb-main">
          <span className="rb-name">{t(`names.${r.region}`)}</span>
          <span className="rb-bar">
            <i style={{ width: `${Math.round((r.points / max) * 100)}%` }} />
          </span>
        </span>
        <span className="rb-stats">
          <b>{t('points', { points: r.points })}</b>
          <span>{t('players', { players: r.players })}</span>
        </span>
      </li>
    );
  };

  if (!data) return loadError ? <ErrorText error={loadError} /> : <PageSkeleton tiles={3} />;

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

      <div className="stack" data-testid="regions-board">
        <ol className="rank-board">{data.board.slice(0, TOP).map((r, i) => row(r, i))}</ol>
        {data.board.length > TOP && (
          <details className="other-tests" open={(data.mine?.rank ?? 0) > TOP}>
            <summary>{t('all', { count: data.board.length - TOP })}</summary>
            <ol className="rank-board" start={TOP + 1}>
              {data.board.slice(TOP).map((r, i) => row(r, TOP + i))}
            </ol>
          </details>
        )}
      </div>
    </section>
  );
}
