'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

const TRIALS = 5;

interface Started {
  sessionId: string;
  token: string;
  state: { delays: number[] };
}
interface Done {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: { avgMs: number; bestMs: number | null; falseStarts: number };
}

/** REAKSIYA (TZ 4.7): press when the signal appears. The server scores the milliseconds. */
export function ReactionView() {
  const t = useTranslations('reaction');
  const { status } = useSession();
  const [phase, setPhase] = useState<'idle' | 'wait' | 'go' | 'done'>('idle');
  const [trial, setTrial] = useState(0);
  const [last, setLast] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Done | null>(null);
  const [error, setError] = useState<unknown>(null);
  const session = useRef<Started | null>(null);
  const times = useRef<(number | null)[]>([]);
  const signalAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const finish = async () => {
    const s = session.current;
    if (!s) return;
    try {
      const done = await api<Done>('POST', `/games/sessions/${s.sessionId}/complete`, {
        token: s.token,
        submission: { times: times.current },
      });
      setOutcome(done);
      setPhase('done');
    } catch (e) {
      setError(e);
      setPhase('idle');
    }
  };

  const next = (index: number) => {
    const s = session.current;
    if (!s) return;
    if (index >= s.state.delays.length) {
      void finish();
      return;
    }
    setTrial(index);
    setPhase('wait');
    timer.current = setTimeout(() => {
      signalAt.current = performance.now();
      setPhase('go');
    }, s.state.delays[index]);
  };

  const begin = async () => {
    setError(null);
    setOutcome(null);
    setLast(null);
    try {
      session.current = await api<Started>('POST', '/games/reaction/sessions', { params: {} });
      times.current = [];
      next(0);
    } catch (e) {
      setError(e);
    }
  };

  const press = (event: { timeStamp: number }) => {
    if (phase === 'wait') {
      if (timer.current) clearTimeout(timer.current);
      times.current.push(null);
      setLast(t('falseStart'));
      next(times.current.length);
    } else if (phase === 'go') {
      const ms = Math.round(event.timeStamp - signalAt.current);
      times.current.push(ms);
      setLast(t('lastTime', { ms }));
      next(times.current.length);
    }
  };

  if (status === 'loading')
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  if (status === 'anonymous') {
    return (
      <div className="stack">
        <h1>{t('title')}</h1>
        <p>{t('needName')}</p>
        <Link className="button primary" href="/start">
          {t('signIn')}
        </Link>
      </div>
    );
  }

  if (phase === 'wait' || phase === 'go') {
    return (
      <div className="stack">
        <p>{t('trial', { n: trial + 1, total: TRIALS })}</p>
        <button
          type="button"
          className={phase === 'go' ? 'button primary' : 'button secondary'}
          style={{ minHeight: '40vh' }}
          data-testid="reaction-pad"
          data-phase={phase}
          onPointerDown={press}
        >
          {phase === 'go' ? t('press') : t('wait')}
        </button>
        {last && <p className="hint">{last}</p>}
      </div>
    );
  }

  if (phase === 'done' && outcome) {
    return (
      <div className="stack" data-testid="reaction-result">
        <h1>{t('resultTitle')}</h1>
        <p>{t('average', { ms: outcome.result.avgMs })}</p>
        {outcome.result.bestMs !== null && <p>{t('best', { ms: outcome.result.bestMs })}</p>}
        <p>{t('score', { score: outcome.score })}</p>
        {outcome.suspicious ? (
          <p className="hint">{t('notCounted')}</p>
        ) : (
          <p className="hint">{t('xp', { xp: outcome.xpGranted })}</p>
        )}
        <button type="button" className="button primary" onClick={() => setPhase('idle')}>
          {t('again')}
        </button>
        {!outcome.suspicious && (
          <Link
            className="button secondary"
            href={`/cards?kind=result&session=${outcome.sessionId}`}
          >
            {t('makeCard')}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      <button
        type="button"
        className="button primary"
        data-testid="reaction-start"
        onClick={() => void begin()}
      >
        {t('start')}
      </button>
    </div>
  );
}
