'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { ErrorText } from './error-text';
import { NameStep } from './name-step';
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
  const [items, setItems] = useState<Prediction[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api<Prediction[]>('GET', `/predictions?lang=${locale}`));
    } catch (e) {
      setError(e);
    }
  }, [locale]);

  useEffect(() => {
    if (status === 'loading') return;
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [status, load]);

  const pick = async (publicId: string, optionId: string) => {
    setError(null);
    try {
      await api('POST', `/predictions/${publicId}/pick`, { optionId });
    } catch (e) {
      setError(e);
    }
    await load();
  };

  if (!items)
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );

  return (
    <div className="stack" data-testid="predictions">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      {items.length === 0 && <p className="hint">{t('empty')}</p>}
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
          {p.options.map((o) => {
            const mine = p.myOptionId === o.id;
            const right = p.correctOptionId === o.id;
            return (
              <button
                key={o.id}
                type="button"
                className={mine ? 'button primary' : 'button secondary'}
                disabled={p.phase !== 'open' || p.myOptionId !== null || status !== 'signed-in'}
                data-testid="prediction-option"
                data-mine={mine}
                onClick={() => void pick(p.publicId, o.id)}
              >
                {o.label}
                {o.picks !== null && ` · ${o.picks}`}
                {right && ` ✓ ${t('correct')}`}
                {mine && !right && ` · ${t('yourPick')}`}
              </button>
            );
          })}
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
