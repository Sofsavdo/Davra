'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { LettersRound } from './letters-round';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';

type Part = {
  game: 'blitz' | 'word_top';
  status: 'todo' | 'playing' | 'done' | 'missed';
  score: number | null;
};
type Daily = {
  day: string;
  parts: Part[];
  leaderboard: { rank: number; name: string; score: number }[];
  me: { rank: number; score: number } | null;
};
type Started = {
  sessionId: string;
  token: string;
  state: {
    durationSec: number;
    questions?: RoundQuestion[];
    letters?: string[];
    possible?: number;
  };
};

/** The daily challenge (TZ 2.3): the same questions for everybody, one attempt per part. */
export function DailyView() {
  const t = useTranslations('daily');
  const locale = useLocale();
  const { status } = useSession();
  const [daily, setDaily] = useState<Daily | null>(null);
  const [round, setRound] = useState<Started | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (status !== 'signed-in') return;
    let alive = true;
    api<Daily>('GET', `/daily?lang=${locale}`).then(
      (d) => alive && setDaily(d),
      (e) => alive && setError(e),
    );
    return () => {
      alive = false;
    };
  }, [status, locale]);

  const reload = async () => {
    try {
      setDaily(await api<Daily>('GET', `/daily?lang=${locale}`));
    } catch (e) {
      setError(e);
    }
  };

  const play = async (game: Part['game']) => {
    setError(null);
    try {
      const res = await api<{ session: Started; view: Daily }>('POST', `/daily/${game}/play`, {
        lang: locale,
      });
      setDaily(res.view);
      setRound(res.session);
    } catch (e) {
      setError(e);
      void reload();
    }
  };

  const complete = async (submission: unknown) => {
    if (!round) return;
    try {
      await api('POST', `/games/sessions/${round.sessionId}/complete`, {
        token: round.token,
        submission,
      });
    } catch (e) {
      setError(e);
    }
    setRound(null);
    await reload();
  };

  if (status === 'loading')
    return (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  if (status !== 'signed-in') {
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

  if (round?.state.questions) {
    return (
      <QuizRound
        key={round.sessionId}
        questions={round.state.questions}
        durationSec={round.state.durationSec}
        onDone={(answers: RoundAnswer[]) => void complete({ answers })}
      />
    );
  }
  if (round?.state.letters) {
    return (
      <LettersRound
        key={round.sessionId}
        started={{
          state: {
            durationSec: round.state.durationSec,
            letters: round.state.letters,
            possible: round.state.possible ?? 0,
          },
        }}
        onDone={(words) => void complete({ words })}
      />
    );
  }

  return (
    <section className="card stack" data-testid="daily">
      <h1>{t('title')}</h1>
      <p className="hint">{t('intro')}</p>
      <ErrorText error={error} />
      {!daily && !error && (
        <p aria-busy="true" className="loading-block">
          {t('loading')}
        </p>
      )}
      {daily?.parts.length === 0 && <p>{t('empty')}</p>}
      {daily?.parts.map((p) => (
        <div key={p.game} className="stack" data-testid={`daily-${p.game}`} data-status={p.status}>
          <h2>{t(`games.${p.game}`)}</h2>
          {p.status === 'todo' && (
            <button type="button" className="button primary" onClick={() => void play(p.game)}>
              {t('start')}
            </button>
          )}
          {p.status === 'playing' && <p>{t('playing')}</p>}
          {p.status === 'missed' && <p>{t('missed')}</p>}
          {p.status === 'done' && <p>{t('score', { score: p.score ?? 0 })}</p>}
        </div>
      ))}
      {daily?.me && (
        <p data-testid="daily-me">{t('myPlace', { rank: daily.me.rank, score: daily.me.score })}</p>
      )}
      {daily && daily.leaderboard.length > 0 && (
        <div className="stack">
          <h2>{t('top')}</h2>
          <ol>
            {daily.leaderboard.map((r) => (
              <li key={r.rank}>
                {r.name} — {r.score}
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="hint">{t('comeBack')}</p>
    </section>
  );
}
