'use client';

import { AGE_GROUPS } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { meApi } from '@/lib/api';
import { ErrorText } from './error-text';

/** One tap, three buttons; asked only before creating own content (Q31). Under-13 cannot continue. */
export function AgeStep({ onDone }: { onDone(): void }) {
  const t = useTranslations('age');
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function pick(ageGroup: string) {
    setPending(true);
    setError(null);
    try {
      await meApi.update({ ageGroup });
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  if (blocked) return <p className="card">{t('blocked')}</p>;
  return (
    <section className="card stack">
      <h2>{t('title')}</h2>
      {AGE_GROUPS.map((group) => (
        <button
          key={group}
          type="button"
          className="secondary"
          disabled={pending}
          onClick={() => pick(group)}
        >
          {t(group)}
        </button>
      ))}
      <button type="button" className="link-button" onClick={() => setBlocked(true)}>
        {t('under13')}
      </button>
      <p className="hint">{t('why')}</p>
      <ErrorText error={error} />
    </section>
  );
}

/** Terms/privacy consent for profiles that never saw the web name screen, e.g. Telegram-first (Q32). */
export function ConsentStep({ onDone }: { onDone(): void }) {
  const t = useTranslations('consent');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function accept() {
    setPending(true);
    try {
      await meApi.consent('terms');
      await meApi.consent('privacy');
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="card stack">
      <h2>{t('title')}</h2>
      <p className="hint">{t('text')}</p>
      <button type="button" className="primary" disabled={pending} onClick={accept}>
        {t('accept')}
      </button>
      <ErrorText error={error} />
    </section>
  );
}
