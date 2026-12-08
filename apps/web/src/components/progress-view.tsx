'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

type Progress = {
  xp: { xpTotal: number; level: number; levelStartXp: number; nextLevelXp: number };
  streak: {
    current: number;
    best: number;
    playedToday: boolean;
    freezeAvailable: boolean;
    nextMilestone: number | null;
    rewards: { milestone: number; earnedAt: string }[];
  };
  league: {
    week: string;
    daysLeft: number;
    tier: number;
    maxTier: number;
    joined: boolean;
    groupSize: number;
    promotionSlots: number;
    me: { rank: number; xp: number; zone: 'promotion' | 'safe' } | null;
    standings: { rank: number; name: string; xp: number; isMe: boolean }[];
    last: { week: string; tier: number; rank: number; promoted: boolean } | null;
  };
};

/** Level and XP, streak and the weekly league on one screen (TZ 2.3). */
export function ProgressView() {
  const t = useTranslations('progress');
  const tl = useTranslations('legal');
  const { status } = useSession();
  const [data, setData] = useState<Progress | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (status !== 'signed-in') return;
    let alive = true;
    api<Progress>('GET', '/progress').then(
      (d) => alive && setData(d),
      (e) => alive && setError(e),
    );
    return () => {
      alive = false;
    };
  }, [status]);

  if (status === 'loading') return <p aria-busy="true">{t('loading')}</p>;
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
  if (!data) {
    return error ? <ErrorText error={error} /> : <p aria-busy="true">{t('loading')}</p>;
  }

  const { xp, streak, league } = data;
  const span = Math.max(1, xp.nextLevelXp - xp.levelStartXp);
  const pct = Math.min(100, Math.round(((xp.xpTotal - xp.levelStartXp) / span) * 100));

  return (
    <div className="stack" data-testid="progress">
      <h1>{t('title')}</h1>

      <section className="card stack" data-testid="progress-level">
        <h2>{t('level', { level: xp.level })}</h2>
        <progress value={pct} max={100} aria-label={t('levelProgress')} />
        <p className="hint">{t('xp', { xp: xp.xpTotal, next: xp.nextLevelXp })}</p>
      </section>

      <section className="card stack" data-testid="progress-streak">
        <h2>{t('streak')}</h2>
        <p data-testid="streak-current">{t('streakDays', { days: streak.current })}</p>
        <p className="hint">{t('streakBest', { days: streak.best })}</p>
        {streak.current > 0 && !streak.playedToday && <p>{t('streakPlayToday')}</p>}
        {streak.nextMilestone !== null && (
          <p>
            {t('streakNext', {
              days: streak.nextMilestone - streak.current,
              goal: streak.nextMilestone,
            })}
          </p>
        )}
        <p className="hint">{streak.freezeAvailable ? t('freezeReady') : t('freezeUsed')}</p>
        {streak.rewards.length > 0 && (
          <ul>
            {streak.rewards.map((r) => (
              <li key={`${r.milestone}-${r.earnedAt}`}>{t('reward', { days: r.milestone })}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="card stack" data-testid="progress-league" data-joined={league.joined}>
        <h2>{t('league', { tier: t(`tiers.${league.tier}`) })}</h2>
        <p className="hint">{t('leagueEnds', { days: league.daysLeft })}</p>
        {league.last && (
          <p>
            {league.last.promoted
              ? t('lastPromoted', { rank: league.last.rank })
              : t('lastStayed', { rank: league.last.rank })}
          </p>
        )}
        {!league.joined && <p>{t('leagueJoinHint')}</p>}
        {league.me && (
          <p data-testid="league-me">
            {league.me.zone === 'promotion'
              ? t('leagueUp', { rank: league.me.rank, xp: league.me.xp })
              : t('leagueSafe', {
                  rank: league.me.rank,
                  xp: league.me.xp,
                  slots: league.promotionSlots,
                })}
          </p>
        )}
        {league.standings.length > 0 && (
          <ol>
            {league.standings.map((r) => (
              <li key={r.rank} aria-current={r.isMe ? 'true' : undefined}>
                {r.isMe ? <strong>{r.name}</strong> : r.name} — {r.xp} XP
              </li>
            ))}
          </ol>
        )}
      </section>
      <nav className="hint legal-inline" aria-label={tl('terms.title')} data-testid="legal-inline">
        <Link href="/legal/terms">{tl('terms.title')}</Link> ·{' '}
        <Link href="/legal/privacy">{tl('privacy.title')}</Link> ·{' '}
        <Link href="/legal/rules">{tl('rules.title')}</Link>
      </nav>
    </div>
  );
}
