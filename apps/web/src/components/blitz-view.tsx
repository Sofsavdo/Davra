'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

/** Categories with questions shipped today; CEFR, IELTS and Russian join as content is imported. */
const CATEGORIES = ['general', 'logic', 'english'] as const;

interface Question {
  id: string;
  text: string;
  options: string[];
}
interface Started {
  sessionId: string;
  token: string;
  state: { durationSec: number; questions: Question[] };
}
interface Done {
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: { correct: number; answered: number };
}
interface Answer {
  q: string;
  choice: number;
  ms: number;
}

/** Monotonic clock for answer times; called only from event handlers. */
const clock = (): number => performance.now();

/** BLITZ QUIZ (TZ 4.4): 60 seconds; the server scores, the client only collects choices and times. */
export function BlitzView() {
  const t = useTranslations('blitz');
  const locale = useLocale();
  const { status } = useSession();
  const [phase, setPhase] = useState<'pick' | 'play' | 'done'>('pick');
  const [error, setError] = useState<unknown>(null);
  const [session, setSession] = useState<Started | null>(null);
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(60);
  const [outcome, setOutcome] = useState<Done | null>(null);
  const answers = useRef<Answer[]>([]);
  const shownAt = useRef(0);
  const finishing = useRef(false);

  const finish = useCallback(async (s: Started) => {
    if (finishing.current) return;
    finishing.current = true;
    try {
      const done = await api<Done>('POST', `/games/sessions/${s.sessionId}/complete`, {
        token: s.token,
        submission: { answers: answers.current },
      });
      setOutcome(done);
      setPhase('done');
    } catch (e) {
      setError(e);
      setPhase('pick');
    }
  }, []);

  // One timer per round; it ends the round when the clock reaches zero.
  useEffect(() => {
    if (phase !== 'play' || !session) return;
    const endsAt = Date.now() + session.state.durationSec * 1000;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        void finish(session);
      }
    }, 250);
    return () => clearInterval(id);
  }, [phase, session, finish]);

  const start = async (category: (typeof CATEGORIES)[number]) => {
    setError(null);
    try {
      const s = await api<Started>('POST', '/games/blitz/sessions', {
        params: { category, lang: locale },
      });
      answers.current = [];
      finishing.current = false;
      setSession(s);
      setIndex(0);
      setLeft(s.state.durationSec);
      shownAt.current = clock();
      setPhase('play');
    } catch (e) {
      setError(e);
    }
  };

  const choose = (choice: number) => {
    if (!session) return;
    const question = session.state.questions[index];
    if (!question) return;
    answers.current.push({
      q: question.id,
      choice,
      ms: Math.round(clock() - shownAt.current),
    });
    shownAt.current = clock();
    if (index + 1 >= session.state.questions.length) void finish(session);
    else setIndex(index + 1);
  };

  if (status === 'loading') return <p aria-busy="true">{t('loading')}</p>;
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
    const question = session.state.questions[index];
    return (
      <div className="stack" data-testid="blitz-play">
        <p aria-live="polite" data-testid="blitz-time">
          {t('timeLeft', { seconds: left })}
        </p>
        {question && (
          <>
            <h2>{question.text}</h2>
            <div className="options">
              {question.options.map((option, i) => (
                <button
                  key={`${question.id}-${i}`}
                  type="button"
                  className="option"
                  onClick={() => choose(i)}
                >
                  {option}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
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
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      {CATEGORIES.map((c) => (
        <button
          key={c}
          type="button"
          className="button secondary"
          data-testid={`blitz-cat-${c}`}
          onClick={() => void start(c)}
        >
          {t(`categories.${c}`)}
        </button>
      ))}
    </div>
  );
}
