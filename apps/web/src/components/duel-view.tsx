'use client';

import { type IqItem } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { duelFromSession, sendDuelInvite, type DuelInfo } from '@/lib/duel';
import { ErrorText } from './error-text';
import { IqRound } from './iq-round';
import { LettersRound } from './letters-round';
import { NameStep } from './name-step';
import { QuizRound, type RoundAnswer, type RoundQuestion } from './quiz-round';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

type Started = {
  sessionId: string;
  token: string;
  state: {
    mode?: string;
    durationSec: number;
    questions?: RoundQuestion[];
    items?: IqItem[];
    letters?: string[];
    possible?: number;
  };
};

function linkParams(): { ref?: string; src?: string } {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  const src = params.get('src');
  return {
    ref: ref && /^[0-9A-Za-z]{10}$/.test(ref) ? ref : undefined,
    src: src && /^[a-z_]{1,32}$/.test(src) ? src : undefined,
  };
}

/** The invitation text: with a score to beat when the creator has one. */
export function inviteText(
  t: ReturnType<typeof useTranslations>,
  name: string,
  duel: Pick<DuelInfo, 'game' | 'creatorScore'>,
): string {
  const game = t(`games.${duel.game}`);
  return duel.creatorScore === null
    ? t('shareText', { name, game })
    : t('shareScore', { name, game, score: duel.creatorScore });
}

/** One duel (TZ 2.1, 4.4): look, play once on the shared questions, see the result, ask for a rematch. */
export function DuelView({ publicId }: { publicId: string }) {
  const t = useTranslations('duel');
  const router = useRouter();
  const { status, me, isMiniApp } = useSession();
  const [duel, setDuel] = useState<DuelInfo | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [round, setRound] = useState<Started | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The session just finished here: it can start the next duel in the chain. */
  const [lastSession, setLastSession] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDuel(await api<DuelInfo>('GET', `/duels/${publicId}`));
    } catch {
      setMissing(true);
    }
  }, [publicId]);

  // Reload once the session is known: the answer depends on who is looking.
  useEffect(() => {
    if (status === 'loading') return;
    let alive = true;
    api<DuelInfo>('GET', `/duels/${publicId}`).then(
      (d) => alive && setDuel(d),
      () => alive && setMissing(true),
    );
    return () => {
      alive = false;
    };
  }, [status, publicId]);

  const play = async () => {
    setError(null);
    try {
      const res = await api<{ session: Started }>('POST', `/duels/${publicId}/play`);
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
    setLastSession(round.sessionId);
    setRound(null);
    await load();
  };

  const rematch = async () => {
    setError(null);
    try {
      const next = await api<DuelInfo>('POST', `/duels/${publicId}/rematch`);
      router.push(`/d/${next.publicId}`);
    } catch (e) {
      setError(e);
    }
  };

  const share = async () => {
    if (!duel) return;
    const text = inviteText(t, me?.displayName ?? '', duel);
    const sent = await sendDuelInvite(publicId, me?.publicId, text, isMiniApp);
    if (sent === 'copied') setNotice(t('copied'));
    if (sent === 'failed') setNotice(t('copyFailed'));
  };

  /** Chain: the next friend is challenged with the score just made, on the same tasks. */
  const inviteNext = async () => {
    if (!lastSession || !duel) return;
    setError(null);
    try {
      const next = await duelFromSession(lastSession);
      const text = inviteText(t, me?.displayName ?? '', next);
      await sendDuelInvite(next.publicId, me?.publicId, text, isMiniApp);
      router.push(`/d/${next.publicId}`);
    } catch (e) {
      setError(e);
    }
  };

  if (missing) return <p className="card">{t('notFound')}</p>;
  if (!duel) return <PageSkeleton />;

  if (round && duel.game === 'blitz' && round.state.questions) {
    return (
      <QuizRound
        key={round.sessionId}
        questions={round.state.questions}
        durationSec={round.state.durationSec}
        onDone={(answers: RoundAnswer[]) => void complete({ answers })}
      />
    );
  }
  if (round && duel.game === 'iq' && round.state.items) {
    return (
      <IqRound
        key={round.sessionId}
        items={round.state.items}
        onDone={(submission) => void complete({ ...submission })}
      />
    );
  }
  if (round && duel.game === 'word_top') {
    if (round.state.letters) {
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
    if (round.state.questions) {
      return (
        <QuizRound
          key={round.sessionId}
          questions={round.state.questions}
          durationSec={round.state.durationSec}
          onDone={(answers: RoundAnswer[]) => void complete({ answers })}
        />
      );
    }
  }

  const needsName = status === 'anonymous' && duel.state === 'open';
  return (
    <section className="card stack" data-testid="duel" data-state={duel.state}>
      <h1>{duel.role === 'creator' ? t('titleMine') : t('title', { name: duel.creatorName })}</h1>
      <p className="hint">{t(`games.${duel.game}`)}</p>
      {duel.role !== 'creator' && duel.creatorScore !== null && !duel.result && (
        <p className="duel-target" data-testid="duel-target">
          {t('target', { name: duel.creatorName, score: duel.creatorScore })}
        </p>
      )}
      <ErrorText error={error} />

      {duel.result && (
        <div className="stack" data-testid="duel-result">
          <h2>{t(`result.${duel.result.winner}`)}</h2>
          {duel.result.winner !== 'void' && (
            <p>
              {t('scores', {
                me: duel.result.me.score,
                them: duel.result.them.score,
                name: duel.result.them.name,
              })}
            </p>
          )}
        </div>
      )}

      {duel.state === 'expired' && <p>{t('expired')}</p>}
      {duel.state === 'taken' && <p>{t('taken')}</p>}
      {duel.state === 'in_progress' && duel.role !== 'opponent' && (
        <p>{t('waitingOpponentPlay')}</p>
      )}
      {duel.state === 'waiting_for_creator' && duel.role !== 'creator' && (
        <p>{t('waitingCreator')}</p>
      )}

      {duel.role === 'creator' && duel.state === 'open' && (
        <>
          <p>{t('shareHint')}</p>
          <button type="button" className="button primary" onClick={() => void share()}>
            {t('share')}
          </button>
        </>
      )}

      {needsName && (
        <NameStep
          title={t('nameTitle')}
          submitLabel={t('nameSubmit')}
          refId={linkParams().ref}
          src={linkParams().src}
          onDone={() => void load()}
        />
      )}

      {duel.canPlay && (
        <button
          type="button"
          className="button primary"
          data-testid="duel-play"
          onClick={() => void play()}
        >
          {duel.role === 'creator' ? t('playFirst') : t('accept')}
        </button>
      )}

      {duel.state === 'finished' && duel.role !== 'visitor' && (
        <button
          type="button"
          className="button secondary"
          data-testid="duel-rematch"
          onClick={() => void rematch()}
        >
          {t('rematch')}
        </button>
      )}
      {duel.state === 'finished' &&
        duel.game === 'iq' &&
        lastSession &&
        duel.result?.winner !== 'void' && (
          <button
            type="button"
            className="button primary"
            data-testid="duel-invite-next"
            onClick={() => void inviteNext()}
          >
            {t('inviteAgain')}
          </button>
        )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
    </section>
  );
}
