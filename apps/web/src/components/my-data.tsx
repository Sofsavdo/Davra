'use client';

import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { setQueryData, useQuery } from '@/lib/query';
import { ErrorText } from './error-text';

type Kind = 'export' | 'delete';
interface DataRequest {
  id: string;
  kind: Kind;
  status: 'open' | 'done' | 'rejected';
  createdAt: string;
}

const KEY = 'me.data-requests';

/**
 * The privacy policy's promise (TZ 10.1): a person can ask for a copy of their data or for its
 * deletion. The request lands in the admin panel (Users → data requests), where staff handle it.
 */
export function MyData() {
  const t = useTranslations('progress.data');
  const format = useFormatter();
  const list = useQuery<DataRequest[]>(KEY, () => api<DataRequest[]>('GET', '/me/data-requests'), {
    persist: false,
  });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [error, setError] = useState<unknown>(null);

  const open = (kind: Kind) => list.data?.find((r) => r.kind === kind && r.status === 'open');

  async function send(kind: Kind) {
    setBusy(kind);
    setError(null);
    try {
      await api('POST', '/me/data-requests', { kind });
      setConfirming(false);
      setQueryData(KEY, await api<DataRequest[]>('GET', '/me/data-requests'), false);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card stack" data-testid="my-data">
      <h2>{t('title')}</h2>
      <p className="hint">{t('text')}</p>
      {(['export', 'delete'] as const).map((kind) => {
        const pending = open(kind);
        if (pending) {
          return (
            <p key={kind} className="hint" data-testid={`data-${kind}-pending`}>
              {t(`${kind}Pending`, {
                date: format.dateTime(new Date(pending.createdAt), { dateStyle: 'medium' }),
              })}
            </p>
          );
        }
        if (kind === 'delete' && confirming) {
          return (
            <div key={kind} className="stack" role="group" aria-label={t('delete')}>
              <p>{t('deleteConfirm')}</p>
              <div className="row">
                <button
                  type="button"
                  className="button primary"
                  disabled={busy !== null}
                  onClick={() => void send('delete')}
                  data-testid="data-delete-confirm"
                >
                  {t('deleteYes')}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setConfirming(false)}
                >
                  {t('cancel')}
                </button>
              </div>
            </div>
          );
        }
        return (
          <button
            key={kind}
            type="button"
            className={kind === 'delete' ? 'button secondary danger' : 'button secondary'}
            disabled={busy !== null || list.data === undefined}
            onClick={() => (kind === 'delete' ? setConfirming(true) : void send('export'))}
            data-testid={`data-${kind}`}
          >
            {t(kind)}
          </button>
        );
      })}
      <ErrorText error={error} />
    </section>
  );
}
