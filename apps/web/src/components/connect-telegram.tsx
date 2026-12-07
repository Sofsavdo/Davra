'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ApiError, authApi } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

const POLL_MS = 2500;
const MAX_POLLS = 120; // ~5 minutes; the link token itself lives 15 minutes

/**
 * Web guest → Telegram (TZ 3.1, open question Q9): opens the bot with a one-time link token,
 * then waits until the bot has confirmed it. Needed only for prizes and notifications.
 */
export function ConnectTelegram({
  purpose = 'general',
}: {
  purpose?: 'general' | 'notifications';
}) {
  const t = useTranslations('telegram');
  const { accept } = useSession();
  const [state, setState] = useState<'idle' | 'waiting' | 'error'>('idle');
  const [error, setError] = useState<unknown>(null);

  async function connect() {
    setError(null);
    try {
      const { url, linkToken } = await authApi.startLink();
      window.open(url, '_blank', 'noopener');
      setState('waiting');
      for (let i = 0; i < MAX_POLLS; i++) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        try {
          accept(await authApi.completeLink(linkToken));
          setState('idle');
          return;
        } catch (e) {
          if (!(e instanceof ApiError && e.code === 'LINK_PENDING')) throw e;
        }
      }
      throw new ApiError(408, 'LINK_INVALID');
    } catch (e) {
      setError(e);
      setState('error');
    }
  }

  return (
    <div className="stack">
      <button type="button" className="secondary" onClick={connect} disabled={state === 'waiting'}>
        {state === 'waiting'
          ? t('waiting')
          : purpose === 'notifications'
            ? t('notify')
            : t('connect')}
      </button>
      <p className="hint">{purpose === 'notifications' ? t('notifyWhy') : t('why')}</p>
      <ErrorText error={error} />
    </div>
  );
}
