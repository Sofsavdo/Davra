'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { KEYS, useViewerReady } from '@/lib/queries';
import { fetchQuery, useQuery } from '@/lib/query';
import { haptic } from '@/lib/telegram';
import { ErrorText } from './error-text';
import { NameStep } from './name-step';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';

interface Prediction {
  publicId: string;
  title: string;
  phase: 'open' | 'closed' | 'resolved' | 'cancelled';
  closesAt: string;
  xpReward: number;
  options: { id: string; label: string; picks: number | null }[];
  myOptionId: string | null;
  correctOptionId: string | null;
}

/** TAXMIN (TZ 4.7): pick the outcome of an event; the right pick earns XP. No stakes, no money. */
export function PredictionsView() {
  const t = useTranslations('predictions');
  const locale = useLocale();
  const { status } = useSession();
  const key = `${KEYS.predictions}.${locale}`;
  const fetcher = () => api<Prediction[]>('GET', `/predictions?lang=${locale}`);
  const { data: items, error: loadError } = useQuery<Prediction[]>(key, fetcher, {
    enabled: useViewerReady(),
  });
  const [error, setError] = useState<unknown>(null);
  const load = () => fetchQuery(key, fetcher).catch(setError);

  const pick = async (publicId: string, optionId: string) => {
    setError(null);
    haptic('tap');
    try {
      await api('POST', `/predictions/${publicId}/pick`, { optionId });
    } catch (e) {
      setError(e);
    }
    await load();
  };

  if (!items) return loadError ? <ErrorText error={loadError} /> : <PageSkeleton tiles={3} />;

  return (
    <div className="stack" data-testid="predictions">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      {items.length === 0 && <p className="empty-state">{t('empty')}</p>}
      {items.map((p) => (
        <section
          key={p.publicId}
          className="card stack"
          data-testid="prediction"
          data-phase={p.phase}
        >
          <h2>{p.title}</h2>
          <p className="hint">
            {t(`phase.${p.phase}`)} · {t('reward', { xp: p.xpReward })}
            {p.phase === 'open' &&
              ` · ${t('closes', { at: formatDateTime(new Date(p.closesAt), locale) })}`}
          </p>
          <div className="poll">
            {p.options.map((o) => {
              const mine = p.myOptionId === o.id;
              const right = p.correctOptionId === o.id;
              const total = p.options.reduce((sum, x) => sum + (x.picks ?? 0), 0);
              const share =
                o.picks !== null && total > 0 ? Math.round((o.picks / total) * 100) : null;
              return (
                <button
                  key={o.id}
                  type="button"
                  className={`poll-option${mine ? ' mine' : ''}${right ? ' right' : ''}`}
                  disabled={p.phase !== 'open' || p.myOptionId !== null || status !== 'signed-in'}
                  data-testid="prediction-option"
                  data-mine={mine}
                  onClick={() => void pick(p.publicId, o.id)}
                >
                  {share !== null && <i className="poll-fill" style={{ width: `${share}%` }} />}
                  <span className="poll-label">
                    {o.label}
                    {right && ` ✓ ${t('correct')}`}
                    {mine && !right && ` · ${t('yourPick')}`}
                  </span>
                  {share !== null && <b className="poll-share">{share}%</b>}
                </button>
              );
            })}
          </div>
          {p.phase === 'resolved' && p.myOptionId === p.correctOptionId && p.myOptionId && (
            <p>{t('won', { xp: p.xpReward })}</p>
          )}
        </section>
      ))}
      {status === 'anonymous' && (
        <NameStep title={t('nameTitle')} submitLabel={t('nameSubmit')} onDone={() => void load()} />
      )}
      <Link className="button secondary" href="/">
        {t('home')}
      </Link>
    </div>
  );
}
