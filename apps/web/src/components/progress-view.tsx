'use client';

import { Flame } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { type Progress } from '@/lib/progress';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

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
  if (!data) {
    return error ? (
      <ErrorText error={error} />
    ) : (
      <p aria-busy="true" className="loading-block">
        {t('loading')}
      </p>
    );
  }

  const { xp, streak, league } = data;
  const span = Math.max(1, xp.nextLevelXp - xp.levelStartXp);
  const pct = Math.min(100, Math.round(((xp.xpTotal - xp.levelStartXp) / span) * 100));

  return (
    <div className="stack" data-testid="progress">
      <h1>{t('title')}</h1>

      <div className="stat-pair">
        <section className="card stack stat-card" data-testid="progress-level">
          <span
            className="climb-ring xl"
            style={{ ['--p' as string]: pct / 100 }}
            aria-hidden="true"
          >
            <b>{xp.level}</b>
          </span>
          <h2>{t('level', { level: xp.level })}</h2>
          <progress value={pct} max={100} aria-label={t('levelProgress')} />
          <p className="hint">{t('xp', { xp: xp.xpTotal, next: xp.nextLevelXp })}</p>
        </section>

        <section className="card stack stat-card" data-testid="progress-streak">
          <span
            className={streak.current > 0 ? 'flame-badge on' : 'flame-badge'}
            aria-hidden="true"
          >
            <Flame size={34} />
          </span>
          <h2>{t('streak')}</h2>
          <p data-testid="streak-current" className="big-num">
            {t('streakDays', { days: streak.current })}
          </p>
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
      </div>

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
          <ol className="rank-board compact">
            {league.standings.map((r) => (
              <li key={r.rank} aria-current={r.isMe ? 'true' : undefined}>
                <span className="rb-rank">{r.rank}</span>
                <span className="rb-name">{r.name}</span>
                <span className="rb-stats">
                  <b>{r.xp} XP</b>
                </span>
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
