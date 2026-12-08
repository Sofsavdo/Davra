'use client';

import { Crown, Plus, Trophy } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { AdSlot } from './ad-slot';
import { type Climber, MountainScene } from './mountain-scene';
import { bizApi, type Leaderboard, type MyResult } from '@/lib/biz';

/** Leaderboard with the top 3 as a podium (TZ 4.1). */
export function LeaderboardList({
  publicId,
  refreshKey,
}: {
  publicId: string;
  refreshKey?: unknown;
}) {
  const t = useTranslations('quiz');
  const [board, setBoard] = useState<Leaderboard | null>(null);

  useEffect(() => {
    let cancelled = false;
    bizApi
      .leaderboard(publicId)
      .then((b) => !cancelled && setBoard(b))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [publicId, refreshKey]);

  if (!board || board.entries.length === 0) return null;
  return (
    <section className="stack" aria-label={t('leaderboard')}>
      <h2>{t('leaderboard')}</h2>
      <div className="podium-visual" aria-hidden="true">
        {[2, 1, 3].map((rank) => {
          const e = board.entries.find((x) => x.rank === rank);
          if (!e) return <span key={rank} />;
          return (
            <div key={rank} className={`step p${rank}`}>
              {rank === 1 && <Crown size={22} className="crown" />}
              <span className="avatar">{e.displayName.trim().charAt(0).toUpperCase()}</span>
              <span className="pname">{e.displayName}</span>
              <span className="block">{rank}</span>
            </div>
          );
        })}
      </div>
      <ol className="leaderboard" data-testid="leaderboard">
        {board.entries.map((e) => (
          <li
            key={`${e.rank}-${e.displayName}`}
            className={`${e.rank <= 3 ? `podium p${e.rank}` : ''}${e.isMe ? ' me' : ''}`}
          >
            <span className="rank">{e.rank}</span>
            <span className="name">
              {e.displayName}
              {e.isMe && ` (${t('you')})`}
            </span>
            <span className="score">
              {t('score', { score: e.score, total: board.questionCount })}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * A friend's result: the step ladder rises one step per correct answer, 10/10 at the top (TZ 4.1),
 * then the full ranking and "now create yours" as the single main button (TZ 2.2).
 */
export function ResultView({
  publicId,
  result,
  authorName,
}: {
  publicId: string;
  result: MyResult;
  authorName: string;
}) {
  const t = useTranslations('quiz');
  const [climbers, setClimbers] = useState<Climber[]>([]);
  useEffect(() => {
    let alive = true;
    bizApi.leaderboard(publicId).then(
      (b) => {
        if (!alive) return;
        setClimbers(
          b.entries.map((e) => ({
            name: e.displayName,
            ratio: b.questionCount > 0 ? e.score / b.questionCount : 0,
            isMe: e.isMe,
          })),
        );
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [publicId]);
  return (
    <div className="stack">
      <section className="card stack" data-testid="result">
        <Trophy className="result-trophy" size={56} aria-hidden="true" />
        <p className="score-big">{t('score', { score: result.score, total: result.total })}</p>
        <p>{t('rank', { rank: result.rank })}</p>
        <MountainScene
          owner={authorName}
          placed={result.total}
          total={result.total}
          climbers={climbers}
        />
      </section>
      <Link className="button primary" href="/create" data-testid="create-yours">
        <Plus size={18} aria-hidden="true" /> {t('createYours')}
      </Link>
      <p className="hint">{t('createHint')}</p>
      <LeaderboardList publicId={publicId} />
      <AdSlot placement="game_end" />
    </div>
  );
}
