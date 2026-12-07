'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { authApi } from '@/lib/api';
import { ErrorText } from './error-text';
import { RecoveryCodeCard } from './recovery-code-card';
import { useSession } from './session-provider';

export function RecoverForm() {
  const t = useTranslations('recover');
  const router = useRouter();
  const { accept } = useSession();
  const [code, setCode] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [newCode, setNewCode] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const result = await authApi.recover(code);
      accept(result);
      setNewCode(result.recoveryCode ?? null);
      if (!result.recoveryCode) router.push('/');
    } catch (e) {
      setError(e);
    }
  }

  if (newCode) return <RecoveryCodeCard code={newCode} onDone={() => router.push('/')} />;

  return (
    <form className="card stack" onSubmit={submit}>
      <label htmlFor="code">
        <h1>{t('title')}</h1>
      </label>
      <input
        id="code"
        name="code"
        autoComplete="one-time-code"
        autoCapitalize="characters"
        maxLength={8}
        required
        value={code}
        placeholder="K7M2QX"
        onChange={(e) => setCode(e.target.value)}
      />
      <button type="submit" className="primary" disabled={code.trim().length < 6}>
        {t('submit')}
      </button>
      <ErrorText error={error} />
    </form>
  );
}
