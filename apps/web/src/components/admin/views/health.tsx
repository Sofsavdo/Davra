'use client';

import { useTranslations } from 'next-intl';
import { fmtDateTime } from '@/lib/admin';
import { AdminError } from '../admin-error';
import { useLoad } from '../admin-hooks';

interface QueueState {
  name: 'notifications' | 'maintenance' | 'broadcast';
  ok: boolean;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
}
interface HealthData {
  database: { ok: boolean; ms: number };
  queues: QueueState[];
  sellzen: {
    configured: boolean;
    batches: Record<string, number>;
    lastOrderAt: string | null;
    lastStatus: string | null;
  };
  uptimeSeconds: number;
}

/** "Tizim salomatligi": is everything behind the panel working, in plain words (TZ 8.2.13). */
export function Health() {
  const t = useTranslations('admin.health');
  const { data, error, reload } = useLoad<HealthData>('/system-health');
  const dot = (good: boolean) => (
    <span className={good ? 'chip' : 'chip warn'}>{good ? t('ok') : t('bad')}</span>
  );
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <p className="hint">{t('hint')}</p>
      <AdminError error={error} />
      <button type="button" onClick={reload}>
        {t('refresh')}
      </button>
      {data && (
        <>
          <div className="card stack">
            <h3>{t('database')}</h3>
            <p>
              {dot(data.database.ok)} {t('dbSpeed', { ms: data.database.ms })}
            </p>
          </div>
          <div className="card stack">
            <h3>{t('queues')}</h3>
            <p className="hint">{t('queuesHint')}</p>
            <table>
              <thead>
                <tr>
                  <th>{t('queue')}</th>
                  <th>{t('waiting')}</th>
                  <th>{t('active')}</th>
                  <th>{t('delayed')}</th>
                  <th>{t('failed')}</th>
                  <th>{t('state')}</th>
                </tr>
              </thead>
              <tbody>
                {data.queues.map((q) => (
                  <tr key={q.name}>
                    <td>{t(`names.${q.name}`)}</td>
                    <td>{q.waiting}</td>
                    <td>{q.active}</td>
                    <td>{q.delayed}</td>
                    <td>{q.failed}</td>
                    <td>{dot(q.ok && q.failed === 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card stack">
            <h3>{t('sellzen')}</h3>
            <p>
              {dot(data.sellzen.configured)}{' '}
              {data.sellzen.configured ? t('sellzenOn') : t('sellzenOff')}
            </p>
            {data.sellzen.lastOrderAt && (
              <p className="hint">
                {t('lastOrder', {
                  when: fmtDateTime(data.sellzen.lastOrderAt),
                  status: t(`batchStates.${data.sellzen.lastStatus ?? 'requested'}`),
                })}
              </p>
            )}
            <p className="hint">
              {t('batches', {
                imported: data.sellzen.batches.imported ?? 0,
                failed: data.sellzen.batches.failed ?? 0,
              })}
            </p>
          </div>
          <p className="hint">{t('uptime', { minutes: Math.round(data.uptimeSeconds / 60) })}</p>
        </>
      )}
    </section>
  );
}
