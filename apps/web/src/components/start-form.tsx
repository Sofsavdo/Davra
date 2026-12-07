'use client';

import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { authApi } from '@/lib/api';
import { ErrorText } from './error-text';
import { RecoveryCodeCard } from './recovery-code-card';
import { useSession } from './session-provider';

/** Guest onboarding: one field, no login, no phone (TZ 3.1). Consent is explicit (TZ 10.1). */
export function StartForm() {
  const t = useTranslations('start');
  const locale = useLocale();
  const router = useRouter();
  const { accept } = useSession();
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const params = new URLSearchParams(window.location.search);
      const result = await authApi.guest({
        name,
        acceptTerms: true,
        lang: locale,
        ref: params.get('ref') ?? undefined,
        src: params.get('src') ?? undefined,
      });
      accept(result);
      if (result.recoveryCode) setRecoveryCode(result.recoveryCode);
      else router.push('/');
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  if (recoveryCode) return <RecoveryCodeCard code={recoveryCode} onDone={() => router.push('/')} />;

  return (
    <form className="card stack" onSubmit={submit}>
      <label htmlFor="name">
        <h1>{t('title')}</h1>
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
        {t('submit')}
      </button>
      <p className="hint">{t('consent')}</p>
      <ErrorText error={error} />
    </form>
  );
}
