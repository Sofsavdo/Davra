'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useQuery } from '@/lib/query';

type Scope = 'all' | 'friends';
type Ranking = {
  scope: Scope;
  top: { rank: number; name: string; xp: number; isMe: boolean }[];
  me: { rank: number; xp: number } | null;
  players: number;
};

const key = (scope: Scope) => `progress.ranking.${scope}`;
const load = (scope: Scope) => api<Ranking>('GET', `/progress/ranking?scope=${scope}`);

/** One XP ranking: the top 3 and my own place (never the whole list), for everybody or my friends. */
export function XpRanking() {
  const t = useTranslations('hub');
  const [scope, setScope] = useState<Scope>('all');
  const { data } = useQuery<Ranking>(key(scope), () => load(scope));

  return (
    <section className="card stack" data-testid="xp-ranking">
      <h2>{t('rankingTitle')}</h2>
      <div className="iq-tabs" role="tablist">
        {(['all', 'friends'] as const).map((s) => (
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
      {data && (
        <>
          {data.top.length === 0 ? (
            <p className="hint">{t(`empty.${scope}`)}</p>
          ) : (
            <ol className="rank-board compact" data-testid="ranking-list">
              {data.top.slice(0, 3).map((r) => (
                <li key={`${r.rank}-${r.name}`} aria-current={r.isMe ? 'true' : undefined}>
                  <span className="rb-rank">{r.rank}</span>
                  <span className="rb-name">{r.name}</span>
                  <span className="rb-stats">
                    <b>{r.xp} XP</b>
                  </span>
                </li>
              ))}
              {data.me && data.me.rank > 3 && (
                <li aria-current="true" data-testid="ranking-me">
                  <span className="rb-rank">{data.me.rank}</span>
                  <span className="rb-name">{t('you')}</span>
                  <span className="rb-stats">
                    <b>{data.me.xp} XP</b>
                  </span>
                </li>
              )}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
