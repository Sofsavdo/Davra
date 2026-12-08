'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { currentTelegramWebApp } from '@/lib/telegram';

/** The milestone card and a way to put it in a Story (Telegram Story in the Mini App, a download otherwise). */
export function MilestoneView({ publicId }: { publicId: string }) {
  const t = useTranslations('milestone');
  const storyPath = `/card/milestone/${publicId}/story`;

  function shareToTelegramStory() {
    const webApp = currentTelegramWebApp();
    webApp?.shareToStory?.(new URL(storyPath, window.location.origin).toString());
  }

  return (
    <section className="card stack" data-testid="milestone">
      {/* The picture is drawn by the server (Satori). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/card/milestone/${publicId}/preview`}
        alt={t('alt')}
        width={1200}
        height={630}
        style={{ width: '100%', height: 'auto' }}
      />
      {currentTelegramWebApp()?.shareToStory && (
        <button type="button" className="primary" onClick={shareToTelegramStory}>
          {t('storyTelegram')}
        </button>
      )}
      <a className="button secondary" href={storyPath} download data-testid="milestone-download">
        {t('download')}
      </a>
      <Link className="link" href="/">
        {t('home')}
      </Link>
    </section>
  );
}
