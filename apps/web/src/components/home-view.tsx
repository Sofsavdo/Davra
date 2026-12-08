'use client';

import { pickName } from '@/lib/names';
import { Sparkles } from 'lucide-react';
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
      <span className="hero-art" aria-hidden="true">
        {season ? '🎁' : '💜'}
      </span>
    </section>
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

  return (
    <main className="page wide">
      <header className="app-header">
        <h1>
          <Sparkles size={24} aria-hidden="true" />
          {t('title')}
        </h1>
        {status === 'signed-in' && me && (
          <span className="avatar" aria-hidden="true">
            {me.displayName.trim().charAt(0).toUpperCase()}
          </span>
        )}
      </header>
      {status !== 'signed-in' && <p className="tagline">{t('tagline')}</p>}
      <MilestoneNotice />
      {status === 'loading' && (
        <div
          className="skeleton"
          aria-busy="true"
          aria-label={t('loading')}
          data-testid="home-skeleton"
        />
      )}
      {status === 'anonymous' && (
        <div className="home-grid">
          <div className="home-main">
            <HeroCard cta={false} />
          </div>
          <div className="home-side stack">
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
        </div>
      )}
      {status === 'signed-in' && me && (
        <div className="stack">
          <p className="greeting" data-testid="greeting">
            {t('greeting', { name: me.displayName })}
          </p>
          {quiz === undefined && (
            <div
              className="skeleton"
              aria-busy="true"
              aria-label={t('loading')}
              data-testid="home-skeleton"
            />
          )}
          <div className="home-grid">
            <div className="home-main stack">
              {quiz ? <MyTest quiz={quiz} /> : quiz === null && <HeroCard />}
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
              <AnsweredTests />
              {quiz && <HeroCard compact />}
              {draft && (
                <Link
                  className="button secondary"
                  href={`/create?resume=${draft.publicId}`}
                  data-testid="resume-draft"
                >
                  {t('resumeDraft')}
                </Link>
              )}
              <Link className="button secondary" href="/play" data-testid="play-link">
                {t('moreGames')}
              </Link>
              {me.isTelegramVerified ? (
                <p className="hint">{t('telegramConnected')}</p>
              ) : (
                !isMiniApp && <ConnectTelegram />
              )}
            </div>
          </div>
        </div>
      )}
      {status !== 'signed-in' && <SocialProof />}
      <AdSlot placement="home" />
    </main>
  );
}
