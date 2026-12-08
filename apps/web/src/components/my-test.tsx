'use client';

import { Crown, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Link } from '@/i18n/navigation';
import { bizApi, type Leaderboard, quizWebLink, type QuizSummary } from '@/lib/biz';
import { MountainScene } from './mountain-scene';
import { useSession } from './session-provider';

const REFRESH_MS = 20_000;
const TOP = 10;

/**
 * Home centrepiece (TZ 4.1): my test and the live ranking of the friends who know me best.
 * The best-informed friend is at the very top.
 */
export function MyTest({ quiz }: { quiz: QuizSummary }) {
  const t = useTranslations('myTest');
  const locale = useLocale();
  const tiers = useTranslations('tiers');
  const { me } = useSession();
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const publicId = quiz.publicId;
  const refresh = useCallback(() => {
    bizApi.leaderboard(publicId).then(setBoard, () => undefined);
  }, [publicId]);

  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [publicId, refresh]);

  async function share() {
    const link = quizWebLink(window.location.origin, publicId, me?.publicId, 'other', locale);
    if (navigator.share) {
      try {
        await navigator.share({ url: link });
        return;
      } catch {
        // fall through to copying
      }
    }
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    setNotice(t('copied'));
  }

  // Retention: the streak, and how many friends climbed since the last visit (kept on this device).
  const [streak, setStreak] = useState<{ current: number; playedToday: boolean } | null>(null);
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    api<{ streak: { current: number; playedToday: boolean } }>('GET', '/progress').then(
      (p) => setStreak(p.streak),
      () => undefined,
    );
  }, []);
  const total = board?.total;
  useEffect(() => {
    if (total === undefined) return;
    const key = `davra.seen.${publicId}`;
    const seen = Number(localStorage.getItem(key) ?? total);
    localStorage.setItem(key, String(total));
    const timer = setTimeout(() => setFresh(Math.max(0, total - seen)), 0);
    return () => clearTimeout(timer);
  }, [publicId, total]);

  const entries = board?.entries.filter((e) => e.rank <= TOP) ?? [];
  return (
    <section className="card stack my-test" data-testid="my-test">
      <div className="my-test-head">
        <div>
          <h2>{t('title')}</h2>
          <p className="hint">
            {t('friends', { count: quiz.progress.friendsAnswered })} · {tiers(quiz.progress.tier)}
          </p>
        </div>
        <button
          type="button"
          className="secondary icon-only"
          onClick={() => void share()}
          aria-label={t('share')}
          title={t('share')}
          data-testid="my-test-share"
        >
          <Share2 size={20} aria-hidden="true" />
        </button>
      </div>
      {fresh > 0 && (
        <p className="fresh-friends" role="status" data-testid="fresh-friends">
          🎉 {t('newFriends', { count: fresh })}
        </p>
      )}
      {streak && streak.current > 0 && (
        <p className="hint" data-testid="home-streak">
          {t('streak', { days: streak.current })}
          {!streak.playedToday && ` · ${t('streakPlay')}`}
        </p>
      )}
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
      <MountainScene
        owner={me?.displayName ?? ''}
        placed={board?.questionCount ?? 10}
        total={board?.questionCount ?? 10}
        climbers={entries.map((e) => ({
          name: e.displayName,
          ratio: board && board.questionCount > 0 ? e.score / board.questionCount : 0,
          isMe: e.isMe,
        }))}
      />
      {entries.length === 0 ? (
        <p className="empty-state" data-testid="my-test-empty">
          {t('empty')} {t('tip')}
        </p>
      ) : (
        <ol className="leaderboard" data-testid="my-test-board">
          {entries.map((e) => (
            <li key={e.rank} className={e.rank === 1 ? 'podium p1' : undefined}>
              <span className="rank">
                {e.rank === 1 ? <Crown size={16} aria-hidden="true" /> : e.rank}
              </span>
              <span className="name">{e.displayName}</span>
              <span className="score">
                {e.score} / {board?.questionCount}
              </span>
            </li>
          ))}
        </ol>
      )}
      <Link className="link" href={`/q/${quiz.publicId}`}>
        {t('open')}
      </Link>
    </section>
  );
}
