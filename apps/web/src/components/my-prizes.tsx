'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/dates';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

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
  const [items, setItems] = useState<PrizeItem[] | null>(null);
  const [codes, setCodes] = useState<Record<string, { code: string; url: string | null }>>({});
  const [error, setError] = useState<unknown>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(
    () => api<{ items: PrizeItem[] }>('GET', '/me/prizes').then((r) => setItems(r.items), setError),
    [],
  );
  useEffect(() => {
    if (status === 'signed-in') void load();
  }, [status, load]);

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

  if (status === 'loading')
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  if (status !== 'signed-in') {
    return (
      <div className="stack">
        <p>{t('signIn')}</p>
        <Link href="/start">{t('back')}</Link>
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p className="hint">{t('verifyHint')}</p>
      <ErrorText error={error} />
      {items?.length === 0 && <p>{t('empty')}</p>}
      <ul className="stack">
        {(items ?? []).map((p) => (
          <li key={p.id} className="card stack">
            <strong>{p.prize}</strong>
            <span>
              {p.sponsor} · {t(`status.${p.status}`)}
            </span>
            {p.status === 'assigned' && p.claimBy && (
              <span>{t('claimBy', { date: date(p.claimBy) })}</span>
            )}
            {p.expiresAt && p.status !== 'expired' && (
              <span>{t('expires', { date: date(p.expiresAt) })}</span>
            )}
            {(p.status === 'assigned' || p.status === 'delivered') && !codes[p.id] && (
              <button type="button" onClick={() => claim(p.id)}>
                {t('claim')}
              </button>
            )}
            {codes[p.id] && (
              <div className="stack">
                <span>{t('code')}</span>
                <code>{codes[p.id]?.code}</code>
                {codes[p.id]?.url && (
                  <a
                    className="button primary"
                    href={codes[p.id]?.url ?? ''}
                    rel="noopener noreferrer"
                  >
                    {t('activate')}
                  </a>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(codes[p.id]?.code ?? '');
                    setCopied(p.id);
                  }}
                >
                  {copied === p.id ? t('copied') : t('copy')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Link href="/">{t('back')}</Link>
    </div>
  );
}
