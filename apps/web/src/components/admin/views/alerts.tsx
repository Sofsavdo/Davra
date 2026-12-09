'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { type SectionId } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Pager, useAction, useLoad, usePaged } from '../admin-hooks';

interface Alert {
  id: string;
  kind: string;
  severity: 'info' | 'warn' | 'bad';
  count: number;
  params: Record<string, string | number>;
  section: string;
  status: 'open' | 'acked' | 'resolved';
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

const KINDS = new Set([
  'reviewsPending',
  'heldLetters',
  'reports24h',
  'lowStock',
  'overdueInvoices',
  'sellzenFailed',
  'sellzenMismatch',
  'failedJobs',
  'gateAbandonment',
]);

/** Number on the nav badge: alerts nobody has acknowledged yet; refreshed every minute. */
export function AlertsBadge() {
  const { data, reload } = useLoad<{ open: number }>('/alerts/summary');
  useEffect(() => {
    const id = setInterval(reload, 60_000);
    return () => clearInterval(id);
  }, [reload]);
  if (!data || data.open === 0) return null;
  return (
    <span className="chip warn" aria-label={String(data.open)}>
      {data.open}
    </span>
  );
}

/** "Ogohlantirishlar": everything that needs a human, with a way to say "I have seen it" (Q55). */
export function Alerts() {
  const t = useTranslations('admin.alerts');
  const { go } = useAdmin();
  const [showResolved, setShowResolved] = useState(false);
  const list = useLoad<{ items: Alert[] }>(`/alerts?status=${showResolved ? 'resolved' : 'live'}`);
  const { run, error } = useAction(list.reload);
  const paged = usePaged(list.data?.items ?? [], 15);
  const refresh = useCallback(async () => {
    await run('POST', '/alerts/refresh');
  }, [run]);
  const text = (a: Alert) =>
    KINDS.has(a.kind)
      ? t(`kinds.${a.kind}`, { count: a.count, ...a.params })
      : t('kinds.generic', { kind: a.kind });
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <p className="hint">{t('hint')}</p>
      <AdminError error={list.error ?? error} />
      <div className="row">
        <button type="button" onClick={refresh}>
          {t('refresh')}
        </button>
        {!showResolved && (
          <button type="button" onClick={() => run('POST', '/alerts/ack-all')}>
            {t('ackAll')}
          </button>
        )}
        <label>
          <input
            type="checkbox"
            checked={showResolved}
            onChange={(e) => setShowResolved(e.target.checked)}
          />{' '}
          {t('showResolved')}
        </label>
      </div>
      {list.data && list.data.items.length === 0 && (
        <p className="hint">{showResolved ? t('noneResolved') : t('none')}</p>
      )}
      <ul className="stack">
        {paged.rows.map((a) => (
          <li key={a.id} className="card">
            <span className={a.severity === 'bad' ? 'chip warn' : 'chip'}>
              {t(`severity.${a.severity}`)}
            </span>{' '}
            {text(a)}
            <span className="hint">
              {' '}
              —{' '}
              {new Date(
                showResolved ? (a.resolvedAt ?? a.updatedAt) : a.createdAt,
              ).toLocaleString()}
              {a.status === 'acked' ? ` · ${t('acked')}` : ''}
            </span>{' '}
            {!showResolved && (
              <>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => go(a.section as SectionId)}
                >
                  {t('open')}
                </button>
                {a.status === 'open' && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => run('POST', `/alerts/${a.id}/ack`)}
                  >
                    {t('ack')}
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      <Pager {...paged.pager} />
    </section>
  );
}
