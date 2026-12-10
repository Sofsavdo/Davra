'use client';

import {
  BadgeCheck,
  ChevronRight,
  Flame,
  Gift,
  ListChecks,
  Mail,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { lettersApi } from '@/lib/letters';
import { levelRatio } from '@/lib/progress';
import { KEYS, useProgressQuery, useTasksQuery } from '@/lib/queries';
import { useScreenReady } from '@/lib/query';
import { botLink, telegramShareUrl } from '@/lib/share-link';
import { currentTelegramWebApp } from '@/lib/telegram';
import { ConnectTelegram } from './connect-telegram';
import { ErrorText } from './error-text';
import { HeroAvatar } from './hero-avatar';
import { PageSkeleton } from './page-skeleton';
import { useSession } from './session-provider';
import { XpRanking } from './xp-ranking';

/** Profile: hero and rank by XP, streak, friends, top 3 + my place, tasks, shortcuts (TZ 2.3). */
export function ProgressView() {
  const t = useTranslations('hub');
  const tr = useTranslations('rank');
  const tt = useTranslations('tasks');
  const { status, me, isMiniApp } = useSession();
  const { data, error } = useProgressQuery();
  const tasksData = useTasksQuery().data;
  const tasksLeft = tasksData?.xpLeft ?? 0;
  // Level and tasks appear in one frame (the tasks card never pops in under the rest).
  const tasksReady = useScreenReady([KEYS.tasks], 1200);
  const [copied, setCopied] = useState(false);

  /** Invites a friend with one tap: the Telegram share sheet with my secret-letter link (no test to make first). */
  async function invite() {
    try {
      const box = await lettersApi.mine();
      const link = botLink('letter_box', box.publicId, me?.publicId, 'telegram');
      void lettersApi.shareEvent({
        objectId: box.publicId,
        event: 'share_click',
        ref: me?.publicId,
      });
      const webApp = currentTelegramWebApp();
      if (isMiniApp && webApp) {
        webApp.openTelegramLink(telegramShareUrl(link, t('inviteText')));
        return;
      }
      if (navigator.share) {
        try {
          await navigator.share({ text: t('inviteText'), url: link });
          return;
        } catch {
          // dismissed or unsupported: fall through to copying
        }
      }
      await navigator.clipboard?.writeText(link).catch(() => undefined);
      setCopied(true);
    } catch {
      // The profile stays usable; the button simply does nothing until the next tap works.
    }
  }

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

  const { xp, streak } = data;
  const rank = xp.rank;
  const ratio = levelRatio(xp);
  const toNext = rank.nextXp === null ? 0 : Math.max(0, rank.nextXp - xp.xpTotal);

  return (
    <div className="stack" data-testid="progress">
      <section className="card stack hub-hero" data-testid="progress-level">
        <div className="hub-hero-top" data-testid="profile-head">
          <HeroAvatar rank={rank.code} size={104} label={t('heroLabel', { rank: tr(rank.code) })} />
          <div className="profile-who">
            <h1>{me?.displayName ?? t('title')}</h1>
            {me?.isTelegramVerified && (
              <p className="hint">
                <BadgeCheck size={14} aria-hidden="true" /> {t('telegramVerified')}
              </p>
            )}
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
        </section>
        <section className="card stack stat-card" data-testid="progress-invites">
          <span className="flame-badge on" aria-hidden="true">
            <Users size={26} />
          </span>
          <p className="big-num" data-testid="invited-count">
            {t('invited', { n: data.invited })}
          </p>
          <button
            type="button"
            className="link"
            data-testid="invite-friend"
            onClick={() => void invite()}
          >
            <Share2 size={14} aria-hidden="true" /> {copied ? t('inviteCopied') : t('inviteCta')}
          </button>
        </section>
      </div>

      <XpRanking />

      {!isMiniApp && me && !me.isTelegramVerified && <ConnectTelegram />}
      <section className="card settings-list" data-testid="profile-settings">
        <h2>{t('settings')}</h2>
        {(
          [
            ['/tasks', ListChecks, 'settingsTasks'],
            ['/letters', Mail, 'settingsLetters'],
            ['/prizes', Gift, 'settingsPrizes'],
            ['/cards', Sparkles, 'settingsCards'],
          ] as const
        ).map(([href, Icon, key]) => (
          <Link key={href} className="settings-row" href={href}>
            <Icon size={20} aria-hidden="true" />
            <span>{t(key)}</span>
            {href === '/tasks' && tasksLeft > 0 && (
              <span className="chip" data-testid="tasks-left">
                {tt('left', { xp: tasksLeft })}
              </span>
            )}
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        ))}
      </section>
    </div>
  );
}
