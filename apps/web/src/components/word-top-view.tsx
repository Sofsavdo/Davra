'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';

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
      setLetters(
        await api<LettersStarted>('POST', '/games/word_top/sessions', {
          params: { mode: 'letters', lang },
        }),
      );
      setPhase('letters');
    } catch (e) {
      setError(e);
    }
  };

  const startTranslate = async () => {
    setError(null);
    try {
      setTranslate(
        await api<TranslateStarted>('POST', '/games/word_top/sessions', {
          params: { mode: 'translate', ...directionFor(locale) },
        }),
      );
      setPhase('translate');
    } catch (e) {
      setError(e);
    }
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
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>{t('title')}</h1>
      <p>{t('intro')}</p>
      <ErrorText error={error} />
      <h2>{t('lettersMode')}</h2>
      {LETTER_LANGS.map((lang) => (
        <button
          key={lang}
          type="button"
          className="button secondary"
          data-testid={`wordtop-letters-${lang}`}
          onClick={() => void startLetters(lang)}
        >
          {t(`langs.${lang}`)}
        </button>
      ))}
      <h2>{t('translateMode')}</h2>
      <button
        type="button"
        className="button secondary"
        data-testid="wordtop-translate"
        onClick={() => void startTranslate()}
      >
        {t('translateStart')}
      </button>
    </div>
  );
}

/** Letters round: tiles, a word box and the list of words typed so far. */
function LettersRound({
  started,
  onDone,
}: {
  started: LettersStarted;
  onDone: (words: string[]) => void;
}) {
  const t = useTranslations('wordTop');
  const { letters, durationSec, possible } = started.state;
  const [words, setWords] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [left, setLeft] = useState(durationSec);
  const finished = useRef(false);
  const latest = useRef(words);
  useEffect(() => {
    latest.current = words;
  });

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onDone(latest.current);
  };
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  useEffect(() => {
    const endsAt = Date.now() + durationSec * 1000;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        finishRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, [durationSec]);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const word = draft.trim().toLowerCase();
    setDraft('');
    if (word.length >= 3 && !words.includes(word)) setWords([...words, word]);
  };

  return (
    <div className="stack" data-testid="wordtop-letters">
      <p aria-live="polite">{t('timeLeft', { seconds: left })}</p>
      <p className="hint">{t('possible', { count: possible })}</p>
      <ul className="tiles" aria-label={t('lettersLabel')}>
        {letters.map((ch, i) => (
          <li key={`${ch}-${i}`}>{ch}</li>
        ))}
      </ul>
      <form onSubmit={add} className="stack">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          autoCapitalize="none"
          autoComplete="off"
          aria-label={t('wordBox')}
          data-testid="wordtop-input"
        />
        <button type="submit" className="button secondary">
          {t('add')}
        </button>
      </form>
      <ul className="list">
        {words.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <button type="button" className="button primary" onClick={finish}>
        {t('finish')}
      </button>
    </div>
  );
}
