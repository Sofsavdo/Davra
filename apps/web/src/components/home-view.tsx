'use client';

import { AdSlot } from './ad-slot';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ConnectTelegram } from './connect-telegram';
import { MilestoneNotice } from './milestone-notice';
import { MyQuizzes } from './my-quizzes';
import { SeasonBanner } from './season-banner';
import { useSession } from './session-provider';
import { SocialProof } from './social-proof';

export function HomeView() {
  const t = useTranslations('home');
  const { status, me, isMiniApp } = useSession();

  return (
    <main className="page">
      <h1>{t('title')}</h1>
      <p className="tagline">{t('tagline')}</p>
      <SeasonBanner />
      <MilestoneNotice />
      {status === 'loading' && <p aria-busy="true">{t('loading')}</p>}
      {status === 'anonymous' && (
        <div className="stack">
          <Link className="button primary" href="/create">
            {t('create')}
          </Link>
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
          <p data-testid="greeting">{t('greeting', { name: me.displayName })}</p>
          <Link className="button primary" href="/create">
            {t('create')}
          </Link>
          <Link className="button secondary" href="/letters" data-testid="letters-link">
            {t('letters')}
          </Link>
          {me.isTelegramVerified && (
            <Link className="button secondary" href="/prizes" data-testid="prizes-link">
              {t('prizes')}
            </Link>
          )}
          <Link className="button primary" href="/daily" data-testid="daily-link">
            {t('daily')}
          </Link>
          <Link className="button secondary" href="/progress" data-testid="progress-link">
            {t('progress')}
          </Link>
          <Link className="button secondary" href="/regions" data-testid="regions-link">
            {t('regions')}
          </Link>
          <Link className="button secondary" href="/cards" data-testid="cards-link">
            {t('cards')}
          </Link>
          <Link className="button secondary" href="/room" data-testid="room-link">
            {t('rooms')}
          </Link>
          <Link className="button secondary" href="/blitz" data-testid="blitz-link">
            {t('blitz')}
          </Link>
          <Link className="button secondary" href="/word-top" data-testid="wordtop-link">
            {t('wordTop')}
          </Link>
          <Link className="button secondary" href="/reaction" data-testid="reaction-link">
            {t('reaction')}
          </Link>
          <Link className="button secondary" href="/memory" data-testid="memory-link">
            {t('memory')}
          </Link>
          <Link className="button secondary" href="/predictions" data-testid="predictions-link">
            {t('predictions')}
          </Link>
          <Link className="button secondary" href="/games" data-testid="games-link">
            {t('externalGames')}
          </Link>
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
