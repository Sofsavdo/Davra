'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { NameStep } from './name-step';
import { useSession } from './session-provider';

/** DAVRA rooms (TZ 4.6): open a room for BLITZ or SO'Z TOP, or enter a code. */
export function RoomLobby() {
  const t = useTranslations('room');
  const locale = useLocale();
  const router = useRouter();
  const { status } = useSession();
  const [code, setCode] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  if (status === 'loading')
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  if (status === 'anonymous') {
    return (
      <NameStep title={t('nameTitle')} submitLabel={t('nameSubmit')} onDone={() => undefined} />
    );
  }

  async function create(game: 'blitz' | 'word_top') {
    setPending(true);
    setError(null);
    try {
      const params =
        game === 'blitz'
          ? { category: 'general', lang: locale }
          : { mode: 'letters', lang: locale };
      const room = await api<{ code: string }>('POST', '/rooms', { game, params });
      router.push(`/room/${room.code}`);
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="stack" data-testid="room-lobby">
      <h1>{t('title')}</h1>
      <section className="card stack">
        <h2>{t('createTitle')}</h2>
        <button
          type="button"
          className="primary"
          disabled={pending}
          onClick={() => void create('blitz')}
          data-testid="room-create-blitz"
        >
          {t('games.blitz')}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={pending}
          onClick={() => void create('word_top')}
        >
          {t('games.word_top')}
        </button>
      </section>
      <section className="card stack">
        <h2>{t('joinTitle')}</h2>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={6}
          placeholder={t('codePlaceholder')}
          aria-label={t('codePlaceholder')}
          data-testid="room-code-input"
        />
        <button
          type="button"
          className="primary"
          disabled={code.trim().length !== 6}
          onClick={() => router.push(`/room/${code.trim()}`)}
          data-testid="room-open"
        >
          {t('open')}
        </button>
      </section>
      <ErrorText error={error} />
    </div>
  );
}
