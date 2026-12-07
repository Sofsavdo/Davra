'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { type AuthResponse, authApi } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

/** Creates a guest profile from just a name (TZ 3.1); the consent line is shown with the field. */
export function NameStep({
  title,
  submitLabel,
  refId,
  src,
  onDone,
}: {
  title: string;
  submitLabel: string;
  refId?: string;
  src?: string;
  onDone(result: AuthResponse): void;
}) {
  const t = useTranslations('start');
  const locale = useLocale();
  const { accept } = useSession();
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await authApi.guest({
        name,
        acceptTerms: true,
        lang: locale,
        ref: refId,
        src,
      });
      accept(result);
      onDone(result);
    } catch (e) {
      setError(e);
      setPending(false);
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <label htmlFor="name">
        <h2>{title}</h2>
      </label>
      <input
        id="name"
        name="name"
        autoComplete="given-name"
        maxLength={32}
        required
        value={name}
        placeholder={t('placeholder')}
        onChange={(e) => setName(e.target.value)}
      />
      <button type="submit" className="primary" disabled={pending || name.trim() === ''}>
        {submitLabel}
      </button>
      <p className="hint">{t('consent')}</p>
      <ErrorText error={error} />
    </form>
  );
}
