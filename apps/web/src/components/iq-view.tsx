'use client';

import { type IqItem } from '@davra/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { duelFromSession, sendDuelInvite } from '@/lib/duel';
import { ErrorText } from './error-text';
import { IqCertificate } from './iq-certificate';
import { IqRound, type IqSubmission } from './iq-round';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';

interface Started {
  sessionId: string;
  token: string;
  state: { items: IqItem[] };
}
export interface IqResult {
  iq: number;
  low: number;
  high: number;
  percentile: number;
  correct: number;
  answered: number;
  total: number;
  reliable?: boolean;
  bySkill: Record<'reasoning' | 'quantitative' | 'spatial', { correct: number; total: number }>;
}
interface Done {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  result: IqResult;
}
interface Rating {
  top: { rank: number; name: string; iq: number; mine?: boolean }[];
  me: { rank: number; iq: number } | null;
  players: number;
  scope: 'all' | 'friends';
}

/** The rating: the best counted result of each person; "friends" shows people tied to you by a link or duel. */
function IqRating({ refreshKey, initial }: { refreshKey: string; initial: 'all' | 'friends' }) {
  const t = useTranslations('iq');
  const { me } = useSession();
  const [scope, setScope] = useState<'all' | 'friends'>(initial);
  const [rating, setRating] = useState<Rating | null>(null);
  useEffect(() => {
    let live = true;
    api<Rating>('GET', `/iq/rating?scope=${scope}`)
      .then((r) => live && setRating(r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [refreshKey, scope]);
  const tabs = (
    <div className="iq-tabs" role="tablist">
      {(['friends', 'all'] as const).map((k) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={scope === k}
          className={scope === k ? 'on' : ''}
          data-testid={`iq-tab-${k}`}
          onClick={() => setScope(k)}
        >
          {t(`rating.${k}`)}
        </button>
      ))}
    </div>
  );
  if (!rating) return null;
  if (rating.players === 0 && scope === 'all') return null;
  return (
    <section className="card stack iq-rating" data-testid="iq-rating">
      <h2>{t('rating.title')}</h2>
      {tabs}
      {rating.players === 0 ? (
        <p className="hint">{t('rating.noFriends')}</p>
      ) : (
        <ol className="iq-rating-list">
          {rating.top.slice(0, 10).map((row) => (
            <li key={row.rank} className={row.name === me?.displayName ? 'me' : ''}>
              <span>{row.rank}</span>
              <span>{row.name}</span>
              <strong>{row.iq}</strong>
            </li>
          ))}
        </ol>
      )}
      {rating.me ? (
        <p className="hint">{t('rating.me', { rank: rating.me.rank, players: rating.players })}</p>
      ) : (
        <p className="hint">{t('rating.none')}</p>
      )}
    </section>
  );
}

/** Skill split under the certificate. */
function Skills({ result }: { result: IqResult }) {
  const t = useTranslations('iq');
  return (
    <ul className="iq-skills card">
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
  );
}

/** IQ TEST: 25 original reasoning tasks, scored on the server. */
export function IqView() {
  const t = useTranslations('iq');
  const tDuel = useTranslations('duel');
  const { status, me, isMiniApp } = useSession();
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

  const finish = async (s: Started, submission: IqSubmission) => {
    try {
      const done = await api<Done>('POST', `/games/sessions/${s.sessionId}/complete`, {
        token: s.token,
        submission,
      });
      setOutcome(done);
      setPhase('done');
    } catch (e) {
      setError(e);
      setPhase('intro');
    }
  };

  /** One tap: the duel is made from this very test and the share sheet opens with the score in it. */
  const inviteFriends = async (done: Done) => {
    setError(null);
    try {
      const duel = await duelFromSession(done.sessionId);
      const text = tDuel('shareScore', {
        name: me?.displayName ?? '',
        game: tDuel('games.iq'),
        score: done.result.iq,
      });
      await sendDuelInvite(duel.publicId, me?.publicId, text, isMiniApp);
      router.push(`/d/${duel.publicId}`);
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
      <IqRound
        key={session.sessionId}
        items={session.state.items}
        onDone={(submission) => void finish(session, submission)}
      />
    );
  }

  if (phase === 'done' && outcome) {
    const r = outcome.result;
    return (
      <div className="stack" data-testid="iq-done">
        <IqCertificate
          name={me?.displayName ?? ''}
          iq={r.iq}
          low={r.low}
          high={r.high}
          percentile={r.percentile}
        />
        {outcome.suspicious && (
          <p className="card hint" data-testid="iq-unreliable">
            {t('notCounted')}
          </p>
        )}
        <Skills result={r} />
        {!outcome.suspicious && (
          <>
            <button
              type="button"
              className="button primary"
              data-testid="iq-challenge"
              onClick={() => void inviteFriends(outcome)}
            >
              {t('challenge')}
            </button>
            <p className="hint">{t('challengeHint')}</p>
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
        <IqRating refreshKey={outcome.sessionId} initial="friends" />
        <p className="hint">{t('disclaimer')}</p>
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
      <p className="hint">{t('disclaimerShort')}</p>
      <IqRating refreshKey="intro" initial="all" />
    </div>
  );
}
