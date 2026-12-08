'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { can } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Table, useLoad } from '../admin-hooks';

interface Overview {
  periodDays: number;
  northStar: { activeCreators: number };
  kFactor: {
    daily: { day: string; referredSignups: number; activeUsers: number; k: number }[];
    weekly: { referredSignups: number; activeUsers: number; k: number };
  };
  retention: { day: number; eligible: number; retained: number; rate: number }[];
  funnels: { objectType: string; event: string; count: number }[];
  games: {
    game: string;
    started: number;
    completed: number;
    completionRate: number;
    avgDurationMs: number;
    suspicious: number;
  }[];
  duels: { created: number; accepted: number; acceptRate: number };
  rooms: { finished: number; avgPlayers: number };
}

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/** Product analytics (TZ 11): North Star, K-factor, retention, loop funnels, games. Aggregates only. */
export function Analytics() {
  const t = useTranslations('admin.analytics');
  /** Plain name for a raw object/event code; unknown codes are shown as they are. */
  const named = (group: 'objects' | 'events', code: string) =>
    t.has(`${group}.${code}`) ? t(`${group}.${code}`) : code;
  const { me } = useAdmin();
  const [days, setDays] = useState(14);
  const { data, error } = useLoad<Overview>(`/analytics/overview?days=${days}`);

  return (
    <section className="stack" data-testid="analytics">
      <h2>{t('title')}</h2>
      <AdminError error={error} />
      <label>
        {t('days')}
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[7, 14, 30, 90].map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </label>
      {can(me, 'analytics.export') && (
        <a className="link-button" href={`/api/v1/admin/analytics/export.csv?days=${days}`}>
          {t('export')}
        </a>
      )}
      {data && (
        <>
          <div className="admin-tiles">
            <div className="admin-tile">
              <span className="hint">{t('northStar')}</span>
              <strong>{data.northStar.activeCreators}</strong>
            </div>
            <div className="admin-tile">
              <span className="hint">{t('kWeekly')}</span>
              <strong>{data.kFactor.weekly.k}</strong>
            </div>
            {data.retention.map((r) => (
              <div className="admin-tile" key={r.day}>
                <span className="hint">{t('retention', { day: r.day })}</span>
                <strong>{pct(r.rate)}</strong>
              </div>
            ))}
            <div className="admin-tile">
              <span className="hint">{t('duelAccept')}</span>
              <strong>{pct(data.duels.acceptRate)}</strong>
            </div>
            <div className="admin-tile">
              <span className="hint">{t('roomPlayers')}</span>
              <strong>{data.rooms.avgPlayers}</strong>
            </div>
          </div>

          <h3>{t('games')}</h3>
          <Table
            head={[t('game'), t('started'), t('completed'), t('rate'), t('avgSec'), t('flagged')]}
          >
            {data.games.map((g) => (
              <tr key={g.game}>
                <td>{g.game}</td>
                <td>{g.started}</td>
                <td>{g.completed}</td>
                <td>{pct(g.completionRate)}</td>
                <td>{Math.round(g.avgDurationMs / 1000)}</td>
                <td>{g.suspicious}</td>
              </tr>
            ))}
          </Table>

          <h3>{t('funnels')}</h3>
          <Table head={[t('object'), t('event'), t('count')]}>
            {data.funnels.map((f) => (
              <tr key={`${f.objectType}:${f.event}`}>
                <td>{named('objects', f.objectType)}</td>
                <td>{named('events', f.event)}</td>
                <td>{f.count}</td>
              </tr>
            ))}
          </Table>

          <h3>{t('kDaily')}</h3>
          <Table head={[t('day'), t('referred'), t('active'), 'K']}>
            {data.kFactor.daily.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td>{d.referredSignups}</td>
                <td>{d.activeUsers}</td>
                <td>{d.k}</td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </section>
  );
}
