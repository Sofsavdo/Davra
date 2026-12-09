'use client';

import { Flag } from './game-icon';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { AfterGame } from './after-game';
import { ChallengeButton } from './challenge-button';
import { ErrorText } from './error-text';
import { LettersRound } from './letters-round';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

const LETTER_LANGS = ['en', 'ru', 'uz'] as const;

interface LettersStarted {
  sessionId: string;
  token: string;
  state: { mode: 'letters'; durationSec: number; letters: string[]; possible: number };
}
interface TranslateStarted {
  sessionId: string;
  token: string;
  state: { mode: 'translate'; durationSec: number; questions: RoundQuestion[] };
}
interface Done {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: { words?: number; possible?: number; correct?: number; answered?: number };
}

/** The translation direction offered for the interface language: into it from English, or to Uzbek. */
function directionFor(locale: string): { from: string; to: string } {
  return locale === 'en' ? { from: 'en', to: 'uz' } : { from: 'en', to: locale };
}

/** SO'Z TOP (TZ 4.4): make words from letters, or find the translation. The server checks every word. */

export function WordTopView() {
  const t = useTranslations('wordTop');
  const locale = useLocale();
  const { status } = useSession();
  const [phase, setPhase] = useState<'pick' | 'letters' | 'translate' | 'done'>('pick');
  const [error, setError] = useState<unknown>(null);
  const [letters, setLetters] = useState<LettersStarted | null>(null);
  const [translate, setTranslate] = useState<TranslateStarted | null>(null);
  const [outcome, setOutcome] = useState<Done | null>(null);
  const [last, setLast] = useState<Record<string, unknown> | null>(null);

  const complete = async (id: string, token: string, submission: unknown) => {
    try {
      setOutcome(await api<Done>('POST', `/games/sessions/${id}/complete`, { token, submission }));
      setPhase('done');
    } catch (e) {
      setError(e);
      setPhase('pick');
    }
  };

  const startLetters = async (lang: string) => {
    setError(null);
    try {
      const params = { mode: 'letters', lang };
      setLetters(await api<LettersStarted>('POST', '/games/word_top/sessions', { params }));
      setLast(params);
      setPhase('letters');
    } catch (e) {
      setError(e);
    }
  };

  const startTranslate = async () => {
    setError(null);
    try {
      const params = { mode: 'translate', ...directionFor(locale) };
      setTranslate(await api<TranslateStarted>('POST', '/games/word_top/sessions', { params }));
      setLast(params);
      setPhase('translate');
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

  if (phase === 'letters' && letters) {
    return (
      <LettersRound
        key={letters.sessionId}
        started={letters}
        onDone={(words) => void complete(letters.sessionId, letters.token, { words })}
      />
    );
  }
  if (phase === 'translate' && translate) {
    return (
      <QuizRound
        key={translate.sessionId}
        questions={translate.state.questions}
        durationSec={translate.state.durationSec}
        readAloud
        onDone={(answers: RoundAnswer[]) =>
          void complete(translate.sessionId, translate.token, { answers })
        }
      />
    );
  }
  if (phase === 'done' && outcome) {
    return (
      <div className="stack" data-testid="wordtop-result">
        <h1>{t('resultTitle')}</h1>
        <p>{t('score', { score: outcome.score })}</p>
        {outcome.result.words !== undefined && (
          <p>
            {t('words', { words: outcome.result.words, possible: outcome.result.possible ?? 0 })}
          </p>
        )}
        {outcome.result.correct !== undefined && (
          <p>
            {t('correct', {
              correct: outcome.result.correct,
              answered: outcome.result.answered ?? 0,
            })}
          </p>
        )}
        <p className="hint">
          {outcome.suspicious ? t('notCounted') : t('xp', { xp: outcome.xpGranted })}
        </p>
        <button type="button" className="button primary" onClick={() => setPhase('pick')}>
          {t('again')}
        </button>
        {last && (
          <ChallengeButton
            game="word_top"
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
        <AfterGame current="wordTop" />
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      <h2>{t('lettersMode')}</h2>
      <div className="choice-grid">
        {LETTER_LANGS.map((lang) => (
          <button
            key={lang}
            type="button"
            className="choice"
            data-testid={`wordtop-letters-${lang}`}
            onClick={() => void startLetters(lang)}
          >
            <span className="g-icon g-md tone-flag" aria-hidden="true">
              <Flag code={lang} size={30} />
            </span>
            {t(`langs.${lang}`)}
          </button>
        ))}
      </div>
      <h2>{t('translateMode')}</h2>
      <button
        type="button"
        className="choice wide"
        data-testid="wordtop-translate"
        onClick={() => void startTranslate()}
      >
        {t('translateStart')}
      </button>
    </div>
  );
}
