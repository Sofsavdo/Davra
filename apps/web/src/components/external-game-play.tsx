'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

interface Started {
  sessionId: string;
  origin: string;
  launchUrl: string;
}
interface Status {
  status: 'started' | 'completed' | 'expired';
  score: number | null;
  suspicious: boolean;
  xpGranted: number;
}

const POLL_MS = 2500;

/**
 * A provider game in a sandboxed iframe (TZ 4.8). The page never learns the score from the game:
 * the provider's server reports it, and this page only asks our own server for the outcome.
 */
export function ExternalGamePlay({ code }: { code: string }) {
  const t = useTranslations('externalGames');
  const { status: auth } = useSession();
  const [started, setStarted] = useState<Started | null>(null);
  const [outcome, setOutcome] = useState<Status | null>(null);
  const [error, setError] = useState<unknown>(null);
  const done = useRef(false);

  const begin = async () => {
    setError(null);
    setOutcome(null);
    done.current = false;
    try {
      setStarted(await api<Started>('POST', `/external-games/${code}/sessions`));
    } catch (e) {
      setError(e);
    }
  };

  const check = useCallback(async () => {
    if (!started || done.current) return;
    try {
      const s = await api<Status>('GET', `/external-games/sessions/${started.sessionId}`);
      if (s.status !== 'started') {
        done.current = true;
        setOutcome(s);
      }
    } catch {
      // The next tick tries again.
    }
  }, [started]);

  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => void check(), POLL_MS);
    // The game may tell the page it is done; the page then asks the server straight away.
    const onMessage = (e: MessageEvent) => {
      if (e.origin === started.origin && (e.data as { type?: string })?.type === 'davra:finished') {
        void check();
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearInterval(id);
      window.removeEventListener('message', onMessage);
    };
  }, [started, check]);

  if (auth === 'loading')
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  if (auth === 'anonymous') {
    return (
      <div className="stack">
        <p>{t('needName')}</p>
        <Link className="button primary" href="/start">
          {t('signIn')}
        </Link>
      </div>
    );
  }

  if (started && !outcome) {
    return (
      <div className="stack" data-testid="external-play">
        <iframe
          title={code}
          src={started.launchUrl}
          sandbox="allow-scripts allow-same-origin"
          referrerPolicy="no-referrer"
          allow=""
          style={{ width: '100%', height: '70vh', border: 0 }}
        />
        <p className="hint">{t('waiting')}</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{code}</h1>
      <ErrorText error={error} />
      {outcome && (
        <div data-testid="external-result">
          <p>{t('score', { score: outcome.score ?? 0 })}</p>
          <p className="hint">
            {outcome.status === 'expired'
              ? t('expired')
              : outcome.suspicious
                ? t('notCounted')
                : t('xp', { xp: outcome.xpGranted })}
          </p>
        </div>
      )}
      <button
        type="button"
        className="button primary"
        data-testid="external-start"
        onClick={() => void begin()}
      >
        {outcome ? t('again') : t('start')}
      </button>
      <Link className="button secondary" href="/games">
        {t('back')}
      </Link>
    </div>
  );
}
