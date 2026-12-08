'use client';

import { pickName } from '@/lib/names';
import { ChevronRight, Flame } from 'lucide-react';
import { AdSlot } from './ad-slot';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ConnectTelegram } from './connect-telegram';
import { MilestoneNotice } from './milestone-notice';
import { AnsweredTests } from './answered-tests';
import { MyTest } from './my-test';
import { useSeason } from './season-banner';
import { HERO_ROUTES } from '@/lib/seasons';
import { useEffect, useState } from 'react';
import { bizApi, type QuizSummary } from '@/lib/biz';
import { useSession } from './session-provider';
import { SocialProof } from './social-proof';
import { BrandMark } from './brand-mark';
import { GameIcon, type GameLook } from './game-icon';
import { levelRatio, useProgress } from '@/lib/progress';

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
          ? {
              background: `linear-gradient(rgb(0 0 0 / 28%), rgb(0 0 0 / 28%)), linear-gradient(135deg, ${season.skin.from}, ${season.skin.to})`,
            }
          : undefined
      }
    >
      <h2>{season ? ts('banner', { name: pickName(season.names, locale) }) : t('heroTitle')}</h2>
      <p>{season?.skin ? season.skin.elements.join(' ') : t('heroText')}</p>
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
      <HeroMountains />
    </section>
  );
}

const QUICK: { key: GameLook; href: string }[] = [
  { key: 'daily', href: '/daily' },
  { key: 'blitz', href: '/blitz' },
  { key: 'wordTop', href: '/word-top' },
  { key: 'reaction', href: '/reaction' },
  { key: 'memory', href: '/memory' },
];

/** Layered ridges with a rising sun: the brand's mountain motif inside the hero card. */
function HeroMountains() {
  return (
    <svg className="hero-mountains" viewBox="0 0 320 160" aria-hidden="true">
      <circle cx="226" cy="70" r="34" className="hm-sun" />
      <path className="hm-far" d="M0 160V96l46-30 38 22 52-46 44 34 36-24 56 38 48-30v100z" />
      <path className="hm-mid" d="M0 160v-42l58-34 40 26 54-40 50 40 40-22 78 50v22z" />
      <path className="hm-snow" d="M152 70l-14 12 10-2 8 8 6-10 10 4z" />
      <path className="hm-near" d="M0 160v-22l70-26 60 22 70-30 120 40v16z" />
    </svg>
  );
}

/** Quick games: a swipeable strip on phones, a grid on desktop. */
function QuickGames() {
  const t = useTranslations('home');
  const tp = useTranslations('play');
  return (
    <section className="stack quick-games" aria-labelledby="quick-title">
      <div className="section-head">
        <h2 id="quick-title">{t('quickPlay')}</h2>
        <Link className="see-all" href="/play" data-testid="play-link">
          {t('seeAll')} <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <ul className="quick-strip">
        {QUICK.map((g) => (
          <li key={g.key}>
            <Link className="quick-card" href={g.href}>
              <GameIcon look={g.key} size="lg" />
              <strong>{tp(`names.${g.key}` as never)}</strong>
              <span>{tp(`tags.${g.key}` as never)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Level, XP, streak and league in one card (desktop side column, phone stat chips). */
function ClimbCard() {
  const t = useTranslations('home');
  const { status } = useSession();
  const p = useProgress(status === 'signed-in');
  if (p === undefined) return <div className="skeleton climb-skeleton" aria-hidden="true" />;
  if (!p) return null;
  const ratio = levelRatio(p.xp);
  return (
    <Link className="climb-card" href="/progress" data-testid="climb-card">
      <span className="climb-ring" style={{ ['--p' as string]: ratio }}>
        <b>{p.xp.level}</b>
      </span>
      <span className="climb-body">
        <strong>{t('levelShort', { level: p.xp.level })}</strong>
        <span className="climb-bar">
          <i style={{ width: `${Math.round(ratio * 100)}%` }} />
        </span>
        <span className="hint">
          {t('xpToNext', { xp: Math.max(0, p.xp.nextLevelXp - p.xp.xpTotal) })}
        </span>
      </span>
      <span className={p.streak.current > 0 ? 'climb-streak on' : 'climb-streak'}>
        <Flame size={20} aria-hidden="true" />
        <b>{p.streak.current}</b>
      </span>
      <span className="climb-league hint">
        {p.league.me ? t('leagueRank', { rank: p.league.me.rank }) : t('noLeague')}
      </span>
    </Link>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div className="skeleton" aria-busy="true" aria-label={label} data-testid="home-skeleton" />
  );
}

export function HomeView() {
  const t = useTranslations('home');
  const { status, me, isMiniApp } = useSession();
  // undefined = still loading, null = no published test yet
  const [quiz, setQuiz] = useState<QuizSummary | null | undefined>(undefined);
  const [others, setOthers] = useState<QuizSummary[]>([]);
  const [draft, setDraft] = useState<QuizSummary | null>(null);
  useEffect(() => {
    if (status !== 'signed-in') return;
    let cancelled = false;
    bizApi.mine().then(
      (list) => {
        if (cancelled) return;
        const published = list.filter((q) => q.status === 'published');
        setQuiz(published[0] ?? null);
        setOthers(published.slice(1));
        setDraft(list.find((q) => q.status === 'draft') ?? null);
      },
      () => !cancelled && setQuiz(null),
    );
    return () => {
      cancelled = true;
    };
  }, [status]);

  const signedIn = status === 'signed-in' && me;
  return (
    <main className="page wide home">
      <header className="app-header">
        <h1>
          <BrandMark id="bm-home" />
          {t('title')}
        </h1>
        {signedIn && (
          <Link className="avatar" href="/progress" aria-label={me.displayName}>
            {me.displayName.trim().charAt(0).toUpperCase()}
          </Link>
        )}
      </header>
      <MilestoneNotice />
      {status === 'loading' && <Skeleton label={t('loading')} />}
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
              {quiz === undefined && <Skeleton label={t('loading')} />}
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
                <ul className="list" data-testid="other-tests">
                  {others.map((o) => (
                    <li key={o.publicId}>
                      <Link className="answered-row" href={`/q/${o.publicId}`}>
                        <span className="rank-badge">📝</span>
                        <span className="answered-name">
                          {t('friendsCount', { count: o.progress.friendsAnswered })}
                        </span>
                        <span className="answered-score">{o.questionCount}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="home-side stack">
              <ClimbCard />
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
