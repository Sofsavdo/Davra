'use client';

import { BadgeCheck, ChevronRight, Flame, Gift, Mail, Sparkles, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, meApi } from '@/lib/api';
import { levelRatio, type Progress } from '@/lib/progress';
import { KEYS, useProgressQuery, useTasksQuery } from '@/lib/queries';
import { fetchQuery, useScreenReady } from '@/lib/query';
import { ConnectTelegram } from './connect-telegram';
import { ErrorText } from './error-text';
import { HeroAvatar, RANK_CODES } from './hero-avatar';
import { MyData } from './my-data';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';
import { TasksCard } from './tasks-card';
import { XpRanking } from './xp-ranking';

/** Level and XP, streak and the weekly league on one screen (TZ 2.3). */
export function ProgressView() {
  const t = useTranslations('hub');
  const tr = useTranslations('rank');
  const tl = useTranslations('legal');
  const { status, me, isMiniApp } = useSession();
  const { data, error } = useProgressQuery();
  useTasksQuery();
  // Level and tasks appear in one frame (the tasks card never pops in under the rest).
  const tasksReady = useScreenReady([KEYS.tasks], 1200);

  if (status === 'loading') return <PageSkeleton row />;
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
  if (!data || !tasksReady) return error ? <ErrorText error={error} /> : <PageSkeleton row />;

  const { xp, streak, league } = data;
  const rank = xp.rank;
  const gender = data.heroGender ?? 'male';
  const ratio = levelRatio(xp);
  const toNext = rank.nextXp === null ? 0 : Math.max(0, rank.nextXp - xp.xpTotal);

  const chooseGender = async (g: 'male' | 'female') => {
    if (g === gender && data.heroGender) return;
    await meApi.update({ heroGender: g });
    await fetchQuery(KEYS.progress, () => api<Progress>('GET', '/progress'));
  };

  return (
    <div className="stack" data-testid="progress">
      <section className="card stack hub-hero" data-testid="progress-level">
        <div className="hub-hero-top" data-testid="profile-head">
          <HeroAvatar
            gender={gender}
            rank={rank.code}
            size={104}
            label={t('heroLabel', { rank: tr(rank.code) })}
          />
          <div className="profile-who">
            <h1>{me?.displayName ?? t('title')}</h1>
            <p className="hint">
              {me?.isTelegramVerified ? (
                <>
                  <BadgeCheck size={14} aria-hidden="true" /> {t('telegramVerified')}
                </>
              ) : (
                t('telegramNot')
              )}
            </p>
            <p className="hub-rank" data-testid="hub-rank" data-rank={rank.code}>
              {tr(rank.code)}
            </p>
            <p className="big-num" data-testid="hub-xp">
              {t('xpTotal', { xp: xp.xpTotal })}
            </p>
          </div>
        </div>
        <progress value={Math.round(ratio * 100)} max={100} aria-label={t('levelProgress')} />
        <p className="hint" data-testid="hub-next">
          {rank.nextCode ? t('toNext', { xp: toNext, rank: tr(rank.nextCode) }) : t('topRank')}
        </p>
        <ol className="rank-ladder" aria-label={t('ladder')}>
          {RANK_CODES.map((c, i) => (
            <li
              key={c}
              data-on={i <= rank.index}
              aria-current={i === rank.index ? 'step' : undefined}
            >
              <HeroAvatar gender={gender} rank={c} size={34} />
              <span>{tr(c)}</span>
            </li>
          ))}
        </ol>
        <div className="hero-pick" role="group" aria-label={t('pickHero')}>
          {(['male', 'female'] as const).map((g) => (
            <button
              key={g}
              type="button"
              className={g === gender ? 'primary' : 'secondary'}
              aria-pressed={g === gender}
              data-testid={`hero-${g}`}
              onClick={() => void chooseGender(g)}
            >
              {t(`gender.${g}`)}
            </button>
          ))}
        </div>
      </section>

      <div className="stat-pair hub-chips">
        <section className="card stack stat-card" data-testid="progress-streak">
          <span
            className={streak.current > 0 ? 'flame-badge on' : 'flame-badge'}
            aria-hidden="true"
          >
            <Flame size={26} />
          </span>
          <p data-testid="streak-current" className="big-num">
            {t('streakDays', { days: streak.current })}
          </p>
          <p className="hint">
            {streak.current > 0 && !streak.playedToday
              ? t('streakPlayToday')
              : streak.nextMilestone !== null
                ? t('streakNext', {
                    days: streak.nextMilestone - streak.current,
                    goal: streak.nextMilestone,
                  })
                : t('streakBest', { days: streak.best })}
          </p>
        </section>
        <section className="card stack stat-card" data-testid="progress-invites">
          <span className="flame-badge on" aria-hidden="true">
            <Users size={26} />
          </span>
          <p className="big-num" data-testid="invited-count">
            {t('invited', { n: data.invited })}
          </p>
          <Link className="link" href="/create">
            {t('inviteCta')}
          </Link>
        </section>
      </div>

      <XpRanking
        regionCode={data.regionCode}
        onRegionChosen={() =>
          void fetchQuery(KEYS.progress, () => api<Progress>('GET', '/progress'))
        }
      />

      <section className="card stack" data-testid="progress-league" data-joined={league.joined}>
        <h2>{t('league', { tier: t(`tiers.${league.tier}`) })}</h2>
        <p className="hint">
          {league.me
            ? t('leagueLine', { rank: league.me.rank, xp: league.me.xp, days: league.daysLeft })
            : t('leagueJoinHint')}
        </p>
        {league.me && (
          <p data-testid="league-me">
            {league.me.zone === 'promotion'
              ? t('leagueUpShort')
              : t('leagueSafeShort', { slots: league.promotionSlots })}
          </p>
        )}
      </section>
      <TasksCard />
      {!isMiniApp && me && !me.isTelegramVerified && <ConnectTelegram />}
      <section className="card settings-list" data-testid="profile-settings">
        <h2>{t('settings')}</h2>
        {(
          [
            ['/letters', Mail, 'settingsLetters'],
            ['/prizes', Gift, 'settingsPrizes'],
            ['/cards', Sparkles, 'settingsCards'],
          ] as const
        ).map(([href, Icon, key]) => (
          <Link key={href} className="settings-row" href={href}>
            <Icon size={20} aria-hidden="true" />
            <span>{t(key)}</span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        ))}
      </section>
      <MyData />
      <nav className="hint legal-inline" aria-label={tl('terms.title')} data-testid="legal-inline">
        <Link href="/legal/terms">{tl('terms.title')}</Link> ·{' '}
        <Link href="/legal/privacy">{tl('privacy.title')}</Link> ·{' '}
        <Link href="/legal/rules">{tl('rules.title')}</Link>
      </nav>
    </div>
  );
}
