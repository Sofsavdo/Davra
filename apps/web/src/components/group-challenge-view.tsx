'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { AddToGroupCard } from './add-bot';
import { ErrorText } from './error-text';
import { LettersRound } from './letters-round';
import { NameStep } from './name-step';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

type Challenge = {
  publicId: string;
  game: 'blitz' | 'word_top' | string;
  chatTitle: string | null;
  status: 'active' | 'finished' | 'cancelled' | string;
  endsAt: string;
  players: number;
  top: { rank: number; name: string; score: number; isMe: boolean }[];
  me: { state: 'none' | 'playing' | 'done'; score: number | null; attemptsLeft: number };
  canPlay: boolean;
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

/** Group challenge page (TZ 4.5): the group's top 10, one play on the shared questions. */
export function GroupChallengeView({ publicId }: { publicId: string }) {
  const t = useTranslations('groupChallenge');
  const locale = useLocale();
  const { status } = useSession();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState<Started | null>(null);

  const load = useCallback(async () => {
    try {
      setChallenge(await api<Challenge>('GET', `/group-challenges/${publicId}`));
    } catch {
      setMissing(true);
    }
  }, [publicId]);

  // The answer depends on who is looking: reload once the session is known.
  useEffect(() => {
    if (status === 'loading') return;
    let alive = true;
    api<Challenge>('GET', `/group-challenges/${publicId}`).then(
      (c) => alive && setChallenge(c),
      () => alive && setMissing(true),
    );
    return () => {
      alive = false;
    };
  }, [status, publicId]);

  const play = async () => {
    setError(null);
    try {
      const res = await api<{ session: Started }>('POST', `/group-challenges/${publicId}/play`);
      setRound(res.session);
    } catch (e) {
      setError(e);
      void load();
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
    await load();
  };

  if (missing) return <p className="card">{t('notFound')}</p>;
  if (!challenge) return <PageSkeleton />;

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

  const over = challenge.status !== 'active';
  const ends = formatDateTime(new Date(challenge.endsAt), locale);
  return (
    <>
      <section className="card stack" data-testid="group-challenge" data-status={challenge.status}>
        <h1>{t('title', { game: t(`games.${challenge.game}`) })}</h1>
        {challenge.chatTitle && <p className="hint">{challenge.chatTitle}</p>}
        <p className="hint">{over ? t('over') : t('ends', { when: ends })}</p>
        <p>{t('players', { count: challenge.players })}</p>
        <ErrorText error={error} />

        {challenge.top.length > 0 ? (
          <ol data-testid="group-top">
            {challenge.top.map((r) => (
              <li key={r.rank} aria-current={r.isMe ? 'true' : undefined}>
                {r.isMe ? <strong>{r.name}</strong> : r.name} — {r.score}
              </li>
            ))}
          </ol>
        ) : (
          <p className="hint">{t('noScores')}</p>
        )}

        {challenge.me.state === 'done' && (
          <p data-testid="group-me">{t('mine', { score: challenge.me.score ?? 0 })}</p>
        )}
        {challenge.me.state === 'done' && challenge.canPlay && (
          <p className="hint">{t('attemptsLeft', { count: challenge.me.attemptsLeft })}</p>
        )}
        {challenge.me.state === 'playing' && <p>{t('inProgress')}</p>}

        {status === 'anonymous' && !over && (
          <NameStep
            title={t('nameTitle')}
            submitLabel={t('nameSubmit')}
            onDone={() => void load()}
          />
        )}

        {challenge.canPlay && (
          <button
            type="button"
            className="button primary"
            data-testid="group-play"
            onClick={() => void play()}
          >
            {challenge.me.state === 'done' ? t('replay') : t('play')}
          </button>
        )}
      </section>
      {/* Viral loop (TZ 4.5): a player can take the same challenge to their own group. */}
      <AddToGroupCard />
    </>
  );
}
