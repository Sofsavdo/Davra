'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { KEYS, useViewerReady } from '@/lib/queries';
import { fetchQuery, invalidate, setQueryData, useQuery } from '@/lib/query';
import { AfterGame } from './after-game';
import { ErrorText } from './error-text';
import { GameIcon } from './game-icon';
import { PageSkeleton } from './page-skeleton';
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
  const key = `daily.${locale}`;
  const fetcher = () => api<Daily>('GET', `/daily?lang=${locale}`);
  const { data: daily, error: loadError } = useQuery<Daily>(key, fetcher, {
    enabled: useViewerReady() && status === 'signed-in',
  });
  const [round, setRound] = useState<Started | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = () => fetchQuery(key, fetcher).catch(setError);

  const play = async (game: Part['game']) => {
    setError(null);
    try {
      const res = await api<{ session: Started; view: Daily }>('POST', `/daily/${game}/play`, {
        lang: locale,
      });
      setQueryData(key, res.view);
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
    invalidate(KEYS.progress);
    await reload();
  };

  if (status === 'loading') return <PageSkeleton />;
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

  if (!daily) return loadError ? <ErrorText error={loadError} /> : <PageSkeleton />;

  return (
    <div className="stack" data-testid="daily">
      <h1>{t('title')}</h1>
      <p className="hint">{t('intro')}</p>
      <ErrorText error={error} />
      {daily.parts.length === 0 && <p className="empty-state">{t('empty')}</p>}
      <ul className="daily-parts">
        {daily.parts.map((p) => (
          <li
            key={p.game}
            className={`card daily-part status-${p.status}`}
            data-testid={`daily-${p.game}`}
            data-status={p.status}
          >
            <GameIcon look={p.game === 'blitz' ? 'blitz' : 'wordTop'} size="lg" />
            <div className="dp-body">
              <h2>{t(`games.${p.game}`)}</h2>
              {p.status === 'playing' && <p className="hint">{t('playing')}</p>}
              {p.status === 'missed' && <p className="hint">{t('missed')}</p>}
              {p.status === 'done' && (
                <p className="dp-score">{t('score', { score: p.score ?? 0 })}</p>
              )}
            </div>
            {p.status === 'todo' && (
              <button type="button" className="button primary" onClick={() => void play(p.game)}>
                {t('start')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {daily.me && (
        <p className="daily-me" data-testid="daily-me">
          {t('myPlace', { rank: daily.me.rank, score: daily.me.score })}
        </p>
      )}
      {daily.leaderboard.length > 0 && (
        <section className="card stack">
          <h2>{t('top')}</h2>
          <ol className="rank-board">
            {daily.leaderboard.map((r, i) => (
              <li key={r.rank} className={i < 3 ? `top top${i + 1}` : undefined}>
                <span className="rb-rank">{r.rank}</span>
                <span className="rb-main">
                  <span className="rb-name">{r.name}</span>
                </span>
                <span className="rb-stats">
                  <b>{r.score}</b>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="hint">{t('comeBack')}</p>
      {daily.parts.length > 0 && daily.parts.every((p) => p.status !== 'todo') && (
        <AfterGame current="daily" />
      )}
    </div>
  );
}
