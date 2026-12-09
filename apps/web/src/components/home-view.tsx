'use client';

import type React from 'react';

import { pickName } from '@/lib/names';
import { ChevronRight, Flame, PenLine } from 'lucide-react';
import { AdSlot } from './ad-slot';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ConnectTelegram } from './connect-telegram';
import { MilestoneNotice } from './milestone-notice';
import { AnsweredTests } from './answered-tests';
import { MyTest } from './my-test';
import { useSeason } from './season-banner';
import { HERO_ROUTES } from '@/lib/seasons';
import { bizApi, type QuizSummary } from '@/lib/biz';
import {
  boardQueryKey,
  KEYS,
  useAnsweredQuizzes,
  useGameEnabled,
  useMilestones,
  useMyQuizzes,
  useProgressQuery,
  usePublicStats,
  useSeasonQuery,
  useTasksQuery,
} from '@/lib/queries';
import { useQuery, useScreenReady } from '@/lib/query';
import { useSession } from './session-provider';
import { SocialProof } from './social-proof';
import { TasksTeaser } from './tasks-card';
import { BrandMark } from './brand-mark';
import { LanguageSwitcher } from './language-switcher';
import { GameIcon, type GameLook } from './game-icon';
import { levelRatio, useProgress } from '@/lib/progress';
import { HeroAvatar } from './hero-avatar';

/** The home hero: the running season's hero mechanic (TZ 2.3) or the BIZ test when no season runs. */
function HeroCard({ compact = false, cta = true }: { compact?: boolean; cta?: boolean }) {
  const t = useTranslations('home');
  const ts = useTranslations('season');
  const locale = useLocale();
  const season = useSeason();
  return (
    <section
      className={compact ? 'hero-card compact' : 'hero-card'}
      data-testid={season ? 'season-banner' : undefined}
      data-season={season?.code}
      style={
        season?.skin
          ? ({
              ['--skin-from' as string]: season.skin.from,
              ['--skin-to' as string]: season.skin.to,
            } as React.CSSProperties)
          : undefined
      }
    >
      <img
        className="hero-art"
        src="/art/hero-summit.webp"
        srcSet="/art/hero-summit-sm.webp 768w, /art/hero-summit.webp 1280w"
        sizes="(min-width: 1024px) 860px, 100vw"
        alt=""
        width={1280}
        height={720}
        fetchPriority="high"
      />
      <h2>{season ? ts('banner', { name: pickName(season.names, locale) }) : t('heroTitle')}</h2>
      <p>{t('heroText')}</p>
      {!compact && cta && (
        <Link className="button primary" href="/create">
          {t('create')}
        </Link>
      )}
      {season?.heroGame && season.heroGame !== 'biz' && HERO_ROUTES[season.heroGame] && (
        <Link
          className="button primary"
          href={HERO_ROUTES[season.heroGame]!}
          data-testid="season-hero"
        >
          {ts('hero')}
        </Link>
      )}
      {season && (
        <Link className="hero-link" href={`/recap/${season.code}`} data-testid="season-recap-link">
          {ts('recapLink')}
        </Link>
      )}
    </section>
  );
}

const QUICK: { key: GameLook; href: string }[] = [
  { key: 'daily', href: '/daily' },
  { key: 'blitz', href: '/blitz' },
  { key: 'wordTop', href: '/word-top' },
  { key: 'iq', href: '/iq' },
  { key: 'memory', href: '/memory' },
];

/** Quick games: a swipeable strip on phones, a grid on desktop. */
function QuickGames() {
  const t = useTranslations('home');
  const tp = useTranslations('play');
  const enabled = useGameEnabled();
  return (
    <section className="stack quick-games" aria-labelledby="quick-title">
      <div className="section-head">
        <h2 id="quick-title">{t('quickPlay')}</h2>
        <Link className="see-all" href="/play" data-testid="play-link">
          {t('seeAll')} <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <ul className="quick-strip">
        {QUICK.filter((g) => enabled(g.key)).map((g) => (
          <li key={g.key}>
            <Link className="quick-card" href={g.href}>
              <GameIcon look={g.key} size="lg" />
              <strong>{tp(`names.${g.key}` as never)}</strong>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Rank, XP and streak in one card (desktop side column, phone stat chips). */
function ClimbCard() {
  const t = useTranslations('home');
  const tr = useTranslations('rank');
  const { status } = useSession();
  const p = useProgress(status === 'signed-in');
  if (p === undefined) return <div className="skeleton climb-skeleton" aria-hidden="true" />;
  if (!p) return null;
  const ratio = levelRatio(p.xp);
  return (
    <Link className="climb-card" href="/progress" data-testid="climb-card">
      <span className="climb-ring" style={{ ['--p' as string]: ratio }}>
        <HeroAvatar rank={p.xp.rank.code} size={36} round />
      </span>
      <span className="climb-body">
        <strong>{tr(p.xp.rank.code)}</strong>
        <span className="climb-bar">
          <i style={{ width: `${Math.round(ratio * 100)}%` }} />
        </span>
        <span className="hint">
          {p.xp.rank.nextXp === null
            ? t('topRank', { xp: p.xp.xpTotal })
            : t('xpToNext', { xp: Math.max(0, p.xp.rank.nextXp - p.xp.xpTotal) })}
        </span>
      </span>
      <span className={p.streak.current > 0 ? 'climb-streak on' : 'climb-streak'}>
        <Flame size={20} aria-hidden="true" />
        <b>{p.streak.current}</b>
      </span>
    </Link>
  );
}

/** The home screen's shape while its data is unknown: same blocks, same sizes. */
function HomeSkeleton() {
  return (
    <div className="home-skeleton" data-testid="home-skeleton">
      <span className="sk sk-title" />
      <div className="home-grid">
        <div className="home-main stack">
          <span className="sk sk-hero" />
          <span className="sk sk-line short" />
          <div className="sk-row">
            <span className="sk sk-tile" />
            <span className="sk sk-tile" />
            <span className="sk sk-tile" />
          </div>
        </div>
        <div className="home-side stack">
          <span className="sk sk-tile" />
        </div>
      </div>
    </div>
  );
}

export function HomeView() {
  const t = useTranslations('home');
  const format = useFormatter();
  const { status, me, isMiniApp, authReady } = useSession();
  const mine = useMyQuizzes();
  const list = mine.data ?? [];
  const published = list.filter((q) => q.status === 'published');
  // undefined = still loading, null = no published test yet
  const quiz: QuizSummary | null | undefined = mine.settled ? (published[0] ?? null) : undefined;
  const others = published.slice(1);
  const draft = list.find((q) => q.status === 'draft') ?? null;

  const signedIn = status === 'signed-in' && me;
  // The whole screen appears in one frame once its data is known (or after a short cap).
  const ready = useScreenReady(
    signedIn
      ? [
          KEYS.season,
          KEYS.stats,
          KEYS.mine,
          KEYS.progress,
          KEYS.answered,
          KEYS.milestones,
          KEYS.tasks,
          // the "my test" ranking, once we know there is a test
          mine.settled ? (published[0] ? boardQueryKey(published[0].publicId) : null) : KEYS.mine,
        ]
      : [KEYS.season, KEYS.stats],
  );
  // Every widget's request starts here, while the gate waits; the widgets then read the cache.
  useSeasonQuery();
  usePublicStats();
  useProgressQuery();
  useAnsweredQuizzes();
  useMilestones();
  useTasksQuery();
  const firstId = published[0]?.publicId;
  useQuery(firstId ? boardQueryKey(firstId) : null, () => bizApi.leaderboard(firstId!), {
    enabled: authReady,
  });
  if (status === 'loading' || !ready) {
    return (
      <main className="page wide home" aria-busy="true">
        <HomeSkeleton />
      </main>
    );
  }
  return (
    <main className="page wide home">
      <header className="app-header">
        <h1>
          <BrandMark id="bm-home" />
          {t('title')}
        </h1>
        {/* Home has no top bar: the language pill sits here, next to the avatar (one row less). */}
        <div className="app-header-end">
          <LanguageSwitcher />
          {signedIn && (
            <Link className="avatar" href="/progress" aria-label={me.displayName}>
              {me.displayName.trim().charAt(0).toUpperCase()}
            </Link>
          )}
        </div>
      </header>
      <MilestoneNotice />
      {status === 'anonymous' && (
        <>
          <p className="tagline">{t('tagline')}</p>
          <div className="home-grid">
            <div className="home-main stack">
              <HeroCard cta={false} />
              <QuickGames />
            </div>
            <div className="home-side stack">
              <div className="card stack start-card">
                <Link className="button primary" href="/start">
                  {t('start')}
                </Link>
                <Link className="link" href="/recover">
                  {t('haveCode')}
                </Link>
                <Link className="button secondary" href="/play">
                  {t('moreGames')}
                </Link>
              </div>
              <SocialProof />
            </div>
          </div>
        </>
      )}
      {signedIn && (
        <div className="stack">
          <p className="greeting" data-testid="greeting">
            {t('greeting', { name: me.displayName })}
          </p>
          <div className="home-grid">
            <div className="home-main stack">
              {quiz ? <MyTest quiz={quiz} /> : quiz === null && <HeroCard />}
              {draft && (
                <Link
                  className="button secondary"
                  href={`/create?resume=${draft.publicId}`}
                  data-testid="resume-draft"
                >
                  {t('resumeDraft')}
                </Link>
              )}
              <QuickGames />
              {quiz && others.length > 0 && (
                <details className="other-tests" data-testid="other-tests">
                  <summary>{t('otherTests', { count: others.length })}</summary>
                  <ul className="list">
                    {others.map((o) => (
                      <li key={o.publicId}>
                        <Link className="answered-row" href={`/q/${o.publicId}`}>
                          <span className="rank-badge">
                            <PenLine size={16} aria-hidden="true" />
                          </span>
                          <span className="answered-name">
                            {t('friendsCount', { count: o.progress.friendsAnswered })}
                          </span>
                          <span className="answered-score">
                            {format.dateTime(new Date(o.createdAt), { dateStyle: 'short' })}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <div className="home-side stack">
              <ClimbCard />
              <TasksTeaser />
              {quiz && <HeroCard compact />}
              <AnsweredTests />
              {me.isTelegramVerified ? (
                <p className="hint tg-ok">{t('telegramConnected')}</p>
              ) : (
                !isMiniApp && <ConnectTelegram />
              )}
            </div>
          </div>
        </div>
      )}
      <AdSlot placement="home" />
    </main>
  );
}
