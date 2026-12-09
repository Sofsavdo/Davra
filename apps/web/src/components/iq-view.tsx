'use client';

import { type IqItem } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { challenge } from '@/lib/duel';
import { ErrorText } from './error-text';
import { IqRound } from './iq-round';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';
import { playSfx } from '@/lib/sound';

interface Started {
  sessionId: string;
  token: string;
  state: { items: IqItem[]; suggestedMin: number };
}
export interface IqResult {
  iq: number;
  low: number;
  high: number;
  percentile: number;
  correct: number;
  answered: number;
  total: number;
  bySkill: Record<'reasoning' | 'quantitative' | 'spatial', { correct: number; total: number }>;
}
interface Done {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: IqResult;
}

const band = (iq: number): 'b0' | 'b1' | 'b2' | 'b3' | 'b4' =>
  iq < 70 ? 'b0' : iq < 85 ? 'b1' : iq < 115 ? 'b2' : iq < 130 ? 'b3' : 'b4';

/** The result block: the number, its honest range, where it sits among people, and the skill split. */
export function IqResultCard({ result }: { result: IqResult }) {
  const t = useTranslations('iq');
  return (
    <div className="iq-result card stack" data-testid="iq-result">
      <p className="hint">{t('yourIq')}</p>
      <p className="iq-number" data-testid="iq-number">
        {result.iq}
      </p>
      <p className="iq-range">{t('range', { low: result.low, high: result.high })}</p>
      <p>{t(`bands.${band(result.iq)}`)}</p>
      <p>{t('percentile', { percent: result.percentile })}</p>
      <ul className="iq-skills">
        {(['reasoning', 'quantitative', 'spatial'] as const).map((k) => {
          const s = result.bySkill[k];
          return (
            <li key={k}>
              <span>{t(`skills.${k}`)}</span>
              <progress value={s.correct} max={s.total} aria-hidden="true" />
              <strong>
                {s.correct}/{s.total}
              </strong>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** IQ TEST: 30 original reasoning tasks, scored on the server. */
export function IqView() {
  const t = useTranslations('iq');
  const { status } = useSession();
  const router = useRouter();
  const [phase, setPhase] = useState<'intro' | 'play' | 'done'>('intro');
  const [session, setSession] = useState<Started | null>(null);
  const [outcome, setOutcome] = useState<Done | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setError(null);
    setBusy(true);
    try {
      const s = await api<Started>('POST', '/games/iq/sessions', { params: {} });
      setSession(s);
      setPhase('play');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (s: Started, answers: (number | null)[]) => {
    try {
      const done = await api<Done>('POST', `/games/sessions/${s.sessionId}/complete`, {
        token: s.token,
        submission: { answers },
      });
      playSfx('finish');
      setOutcome(done);
      setPhase('done');
    } catch (e) {
      setError(e);
      setPhase('intro');
    }
  };

  if (status === 'loading') return <PageSkeleton />;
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

  if (phase === 'play' && session) {
    return (
      <IqRound
        key={session.sessionId}
        items={session.state.items}
        onDone={(answers) => void finish(session, answers)}
      />
    );
  }

  if (phase === 'done' && outcome) {
    return (
      <div className="stack" data-testid="iq-done">
        <h1>{t('resultTitle')}</h1>
        {outcome.suspicious ? (
          <p className="card">{t('notCounted')}</p>
        ) : (
          <IqResultCard result={outcome.result} />
        )}
        <p className="hint">{t('disclaimer')}</p>
        {!outcome.suspicious && (
          <>
            <button
              type="button"
              className="button primary"
              data-testid="iq-challenge"
              onClick={() => void challenge('iq', {}, router.push, setError)}
            >
              {t('challenge')}
            </button>
            <Link
              className="button secondary"
              data-testid="make-card"
              href={`/cards?kind=result&session=${outcome.sessionId}`}
            >
              {t('makeCard')}
            </Link>
          </>
        )}
        <ErrorText error={error} />
        <button type="button" className="button secondary" onClick={() => setPhase('intro')}>
          {t('again')}
        </button>
      </div>
    );
  }

  return (
    <div className="stack" data-testid="iq-intro">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ul className="iq-facts">
        <li>{t('fact1')}</li>
        <li>{t('fact2')}</li>
        <li>{t('fact3')}</li>
      </ul>
      <p className="hint">{t('disclaimer')}</p>
      <ErrorText error={error} />
      <button
        type="button"
        className="button primary"
        data-testid="iq-start"
        disabled={busy}
        onClick={() => void start()}
      >
        {t('start')}
      </button>
    </div>
  );
}
