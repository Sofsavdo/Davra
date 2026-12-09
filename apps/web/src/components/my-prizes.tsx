'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { KEYS, useTasksQuery, useViewerReady } from '@/lib/queries';
import { fetchQuery, useQuery, useScreenReady } from '@/lib/query';
import { ErrorText } from './error-text';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';
import { TasksTeaser } from './tasks-card';

interface PrizeItem {
  id: string;
  prize: string;
  sponsor: string;
  status: 'assigned' | 'delivered' | 'redeemed' | 'expired' | string;
  expiresAt: string | null;
  claimBy: string | null;
}

/** The user's prizes (TZ 6.7): claim within 7 days, then the code is shown to the owner only. */
export function MyPrizes() {
  const t = useTranslations('prizes');
  const locale = useLocale();
  const { status } = useSession();
  const { data, error: loadError } = useQuery<PrizeItem[]>(
    KEYS.prizes,
    () => api<{ items: PrizeItem[] }>('GET', '/me/prizes').then((r) => r.items),
    // the list holds no codes, but prizes stay out of localStorage all the same
    { enabled: useViewerReady() && status === 'signed-in', persist: false },
  );
  const items = data ?? null;
  useTasksQuery();
  // The channel-task pointer appears with the list, not after it.
  const tasksReady = useScreenReady([KEYS.tasks], 1200);
  const [codes, setCodes] = useState<Record<string, { code: string; url: string | null }>>({});
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = () =>
    fetchQuery(
      KEYS.prizes,
      () => api<{ items: PrizeItem[] }>('GET', '/me/prizes').then((r) => r.items),
      false,
    );

  const date = (iso: string) => formatDate(new Date(iso), locale);

  const claim = async (id: string) => {
    setError(null);
    try {
      const res = await api<{ code: string; activationUrl: string | null }>(
        'POST',
        `/me/prizes/${id}/reveal`,
      );
      setCodes((c) => ({ ...c, [id]: { code: res.code, url: res.activationUrl } }));
      await load();
    } catch (e) {
      setError(e);
    }
  };

  if (status === 'loading') return <PageSkeleton />;
  if (status !== 'signed-in') {
    return (
      <div className="empty-state stack" data-testid="prizes-signin">
        <h1>{t('title')}</h1>
        <p>{t('signIn')}</p>
        <Link className="button primary" href="/start">
          {t('signInCta')}
        </Link>
      </div>
    );
  }
  if (!items || !tasksReady) {
    return loadError ? <ErrorText error={loadError} /> : <PageSkeleton />;
  }

  return (
    <div className="stack" data-testid="prizes">
      <h1>{t('title')}</h1>
      <p className="hint">{t('verifyHint')}</p>
      <TasksTeaser prizes />
      <ErrorText error={error} />
      {items.length === 0 && (
        <div className="empty-state stack" data-testid="prizes-empty">
          <p>{t('empty')}</p>
          <Link className="button primary" href="/play">
            {t('emptyCta')}
          </Link>
        </div>
      )}
      <ul className="prize-list">
        {items.map((p) => (
          <li key={p.id} className={`prize-ticket card status-${p.status}`}>
            <div className="pt-head">
              <strong>{p.prize}</strong>
              <span className="pt-status">{t(`status.${p.status}`)}</span>
            </div>
            <span className="hint">{p.sponsor}</span>
            {p.status === 'assigned' && p.claimBy && (
              <span className="pt-when">{t('claimBy', { date: date(p.claimBy) })}</span>
            )}
            {p.expiresAt && p.status !== 'expired' && (
              <span className="pt-when">{t('expires', { date: date(p.expiresAt) })}</span>
            )}
            {(p.status === 'assigned' || p.status === 'delivered') && !codes[p.id] && (
              <button type="button" className="button primary" onClick={() => claim(p.id)}>
                {t('claim')}
              </button>
            )}
            {codes[p.id] && (
              <div className="pt-code stack-tight">
                <span className="hint">{t('code')}</span>
                <code>{codes[p.id]?.code}</code>
                <div className="pt-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={async () => {
                      await navigator.clipboard?.writeText(codes[p.id]?.code ?? '');
                      setCopied(p.id);
                    }}
                  >
                    {copied === p.id ? t('copied') : t('copy')}
                  </button>
                  {codes[p.id]?.url && (
                    <a
                      className="button primary"
                      href={codes[p.id]?.url ?? ''}
                      rel="noopener noreferrer"
                    >
                      {t('activate')}
                    </a>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
