'use client';

import { Flag, GameIcon } from './game-icon';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { AfterGame } from './after-game';
import { ChallengeButton } from './challenge-button';
import { ErrorText } from './error-text';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

/** Categories with questions shipped today; CEFR, IELTS and Russian join as content is imported. */
const CATEGORIES = ['general', 'english', 'logic', 'math', 'science', 'uzbekistan'] as const;

interface Started {
  sessionId: string;
  token: string;
  state: { durationSec: number; questions: RoundQuestion[] };
}
interface Done {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: { correct: number; answered: number };
}

/** BLITZ QUIZ (TZ 4.4): 60 seconds; the server scores, the client only collects choices and times. */
export function BlitzView() {
  const t = useTranslations('blitz');
  const locale = useLocale();
  const { status } = useSession();
  const [phase, setPhase] = useState<'pick' | 'play' | 'done'>('pick');
  const [error, setError] = useState<unknown>(null);
  const [session, setSession] = useState<Started | null>(null);
  const [outcome, setOutcome] = useState<Done | null>(null);
  const [last, setLast] = useState<Record<string, unknown> | null>(null);

  const finish = async (s: Started, answers: RoundAnswer[]) => {
    try {
      const done = await api<Done>('POST', `/games/sessions/${s.sessionId}/complete`, {
        token: s.token,
        submission: { answers },
      });
      setOutcome(done);
      setPhase('done');
    } catch (e) {
      setError(e);
      setPhase('pick');
    }
  };

  const start = async (category: (typeof CATEGORIES)[number]) => {
    setError(null);
    try {
      const params = { category, lang: locale };
      const s = await api<Started>('POST', '/games/blitz/sessions', { params });
      setLast(params);
      setSession(s);
      setPhase('play');
    } catch (e) {
      setError(e);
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
      <QuizRound
        key={session.sessionId}
        questions={session.state.questions}
        durationSec={session.state.durationSec}
        readAloud={last?.category === 'english'}
        onDone={(answers) => void finish(session, answers)}
      />
    );
  }

  if (phase === 'done' && outcome) {
    return (
      <div className="stack" data-testid="blitz-result">
        <h1>{t('resultTitle')}</h1>
        <p>{t('score', { score: outcome.score })}</p>
        <p>
          {t('correct', { correct: outcome.result.correct, answered: outcome.result.answered })}
        </p>
        {outcome.suspicious ? (
          <p className="hint">{t('notCounted')}</p>
        ) : (
          <p className="hint">{t('xp', { xp: outcome.xpGranted })}</p>
        )}
        <button type="button" className="button primary" onClick={() => setPhase('pick')}>
          {t('again')}
        </button>
        {last && (
          <ChallengeButton
            game="blitz"
            sessionId={outcome.sessionId}
            params={last}
            score={outcome.score}
            counted={!outcome.suspicious}
            label={t('challenge')}
          />
        )}
        {!outcome.suspicious && (
          <Link
            className="button secondary"
            data-testid="make-card"
            href={`/cards?kind=result&session=${outcome.sessionId}`}
          >
            {t('makeCard')}
          </Link>
        )}
        <AfterGame current="blitz" />
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      <div className="choice-grid">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            className="choice"
            data-testid={`blitz-cat-${c}`}
            onClick={() => void start(c)}
          >
            {c === 'english' ? (
              <span className="g-icon g-md tone-flag" aria-hidden="true">
                <Flag code="en" size={30} />
              </span>
            ) : (
              <GameIcon look={c} />
            )}
            {t(`categories.${c}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
