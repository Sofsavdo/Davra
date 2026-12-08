'use client';

import { Sparkles } from 'lucide-react';
import { AdSlot } from './ad-slot';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ConnectTelegram } from './connect-telegram';
import { MilestoneNotice } from './milestone-notice';
import { MyQuizzes } from './my-quizzes';
import { SeasonBanner, useSeason } from './season-banner';
import { HERO_ROUTES } from '@/lib/seasons';
import { useSession } from './session-provider';
import { SocialProof } from './social-proof';

interface GameTile {
  key: string;
  href: string;
  icon: string;
  testid: string;
  featured?: boolean;
  verified?: boolean;
}

/** Second row of the home screen (spec 3.1): games and features as a 2-column grid. */
const GAMES: GameTile[] = [
  { key: 'letters', href: '/letters', icon: '💌', testid: 'letters-link' },
  { key: 'daily', href: '/daily', icon: '⚡', testid: 'daily-link', featured: true },
  { key: 'blitz', href: '/blitz', icon: '⏱️', testid: 'blitz-link' },
  { key: 'wordTop', href: '/word-top', icon: '🔤', testid: 'wordtop-link' },
  { key: 'rooms', href: '/room', icon: '🎥', testid: 'room-link' },
  { key: 'reaction', href: '/reaction', icon: '🎯', testid: 'reaction-link' },
  { key: 'memory', href: '/memory', icon: '🃏', testid: 'memory-link' },
  { key: 'predictions', href: '/predictions', icon: '🔮', testid: 'predictions-link' },
  { key: 'regions', href: '/regions', icon: '🗺️', testid: 'regions-link' },
  { key: 'cards', href: '/cards', icon: '🖼️', testid: 'cards-link' },
  { key: 'progress', href: '/progress', icon: '🏅', testid: 'progress-link' },
  { key: 'externalGames', href: '/games', icon: '🎮', testid: 'games-link' },
  { key: 'prizes', href: '/prizes', icon: '🎁', testid: 'prizes-link', verified: true },
];

export function HomeView() {
  const t = useTranslations('home');
  const ts = useTranslations('season');
  const locale = useLocale();
  const season = useSeason();
  const { status, me, isMiniApp } = useSession();

  return (
    <main className="page">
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
      {status === 'loading' && <p className="tagline">{t('tagline')}</p>}
      {status !== 'signed-in' && <SeasonBanner />}
      <MilestoneNotice />
      {status === 'loading' && <p aria-busy="true">{t('loading')}</p>}
      {status === 'anonymous' && (
        <div className="stack">
          <section className="hero-card">
            <h2>{t('tagline')}</h2>
            <p>{t('heroText')}</p>
            <Link className="button primary" href="/create">
              {t('create')}
            </Link>
            <span className="hero-art" aria-hidden="true">
              💜
            </span>
          </section>
          <Link className="button secondary" href="/start">
            {t('start')}
          </Link>
          <Link className="link" href="/recover">
            {t('haveCode')}
          </Link>
        </div>
      )}
      {status === 'signed-in' && me && (
        <div className="stack">
          <p className="greeting" data-testid="greeting">
            {t('greeting', { name: me.displayName })}
          </p>
          <section
            className="hero-card"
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
            <h2>
              {season
                ? ts('banner', { name: season.names[locale] ?? season.names.uz ?? season.code })
                : t('heroTitle')}
            </h2>
            <p>{season?.skin ? season.skin.elements.join(' ') : t('heroText')}</p>
            <Link className="button primary" href="/create">
              {t('create')}
            </Link>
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
              <Link
                className="hero-link"
                href={`/recap/${season.code}`}
                data-testid="season-recap-link"
              >
                {ts('recapLink')}
              </Link>
            )}
            <span className="hero-art" aria-hidden="true">
              {season ? '🎁' : '💜'}
            </span>
          </section>
          <ul className="game-grid">
            {GAMES.filter((g) => !g.verified || me.isTelegramVerified).map((g) => (
              <li key={g.key}>
                <Link
                  className={`game-card${g.featured ? ' featured' : ''}`}
                  href={g.href}
                  data-testid={g.testid}
                >
                  <span className="icon" aria-hidden="true">
                    {g.icon}
                  </span>
                  {t(g.key as never)}
                </Link>
              </li>
            ))}
          </ul>
          <MyQuizzes />
          {me.isTelegramVerified ? (
            <p className="hint">{t('telegramConnected')}</p>
          ) : (
            !isMiniApp && <ConnectTelegram />
          )}
        </div>
      )}
      <SocialProof />
      <AdSlot placement="home" />
    </main>
  );
}
