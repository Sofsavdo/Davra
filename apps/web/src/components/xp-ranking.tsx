'use client';

import { REGION_CODES } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api, meApi } from '@/lib/api';
import { fetchQuery, useQuery } from '@/lib/query';
import { KEYS } from '@/lib/queries';

type Scope = 'all' | 'region' | 'friends';
type Ranking = {
  scope: Scope;
  top: { rank: number; name: string; xp: number; isMe: boolean }[];
  me: { rank: number; xp: number } | null;
  players: number;
  needRegion?: boolean;
};

const key = (scope: Scope) => `progress.ranking.${scope}`;
const load = (scope: Scope) => api<Ranking>('GET', `/progress/ranking?scope=${scope}`);

/** One XP ranking with three tabs: everybody, my region, my friends. Replaces the scattered boards. */
export function XpRanking({
  regionCode,
  onRegionChosen,
}: {
  regionCode: string | null;
  onRegionChosen(): void;
}) {
  const t = useTranslations('hub');
  const tr = useTranslations('regions');
  const [scope, setScope] = useState<Scope>('all');
  const { data } = useQuery<Ranking>(key(scope), () => load(scope));

  async function chooseRegion(code: string) {
    await meApi.update({ regionCode: code });
    await fetchQuery(key('region'), () => load('region'));
    await fetchQuery(KEYS.regions, () => api('GET', '/regions')).catch(() => undefined);
    onRegionChosen();
  }

  return (
    <section className="card stack" data-testid="xp-ranking">
      <h2>{t('rankingTitle')}</h2>
      <div className="iq-tabs" role="tablist">
        {(['all', 'region', 'friends'] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={scope === s}
            className={scope === s ? 'primary' : 'secondary'}
            data-testid={`ranking-tab-${s}`}
            onClick={() => setScope(s)}
          >
            {t(`scope.${s}`)}
          </button>
        ))}
      </div>
      {scope === 'region' && (!regionCode || data?.needRegion) && (
        <label className="stack">
          <span>{t('pickRegion')}</span>
          <select
            data-testid="ranking-region-select"
            defaultValue=""
            onChange={(e) => void chooseRegion(e.target.value)}
          >
            <option value="" disabled>
              {tr('choose')}
            </option>
            {REGION_CODES.map((c) => (
              <option key={c} value={c}>
                {tr(`names.${c}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {data && !data.needRegion && (
        <>
          {data.top.length === 0 ? (
            <p className="hint">{t(`empty.${scope}`)}</p>
          ) : (
            <ol className="rank-board compact" data-testid="ranking-list">
              {data.top.slice(0, 10).map((r) => (
                <li key={`${r.rank}-${r.name}`} aria-current={r.isMe ? 'true' : undefined}>
                  <span className="rb-rank">{r.rank}</span>
                  <span className="rb-name">{r.name}</span>
                  <span className="rb-stats">
                    <b>{r.xp} XP</b>
                  </span>
                </li>
              ))}
            </ol>
          )}
          {data.me && (
            <p data-testid="ranking-me">{t('myPlace', { rank: data.me.rank, n: data.players })}</p>
          )}
        </>
      )}
      {scope === 'region' && regionCode && (
        <Link className="link" href="/regions" data-testid="regions-link">
          {t('regionsContest')}
        </Link>
      )}
    </section>
  );
}
