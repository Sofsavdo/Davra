'use client';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { addToChannelLink, addToGroupLink } from '@/lib/share-link';
import { currentTelegramWebApp } from '@/lib/telegram';
import { GameIcon } from './game-icon';

/** t.me links open inside Telegram from the Mini App, in a new tab on the web. */
function openTelegram(url: string) {
  const app = currentTelegramWebApp();
  if (app) app.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

/**
 * "Play in your group" (TZ 4.5): one tap adds the bot to a group the person picks, and the bot
 * posts a challenge card there at once. Viral loop: everyone in the group sees the card.
 */
export function AddToGroupCard() {
  const t = useTranslations('addBot');
  return (
    <button
      type="button"
      className="feature-card tone-mint"
      onClick={() => openTelegram(addToGroupLink())}
      data-testid="add-to-group"
    >
      <GameIcon look="group" size="lg" />
      <span className="fc-text">
        <strong>{t('groupTitle')}</strong>
        <span>{t('groupText')}</span>
      </span>
      <span className="fc-go">
        {t('groupButton')} <ChevronRight size={18} aria-hidden="true" />
      </span>
    </button>
  );
}

/** Step 1 of "post to my channel": make the bot an admin of the channel in one tap. */
export function AddToChannelButton() {
  const t = useTranslations('addBot');
  return (
    <button
      type="button"
      className="secondary"
      onClick={() => openTelegram(addToChannelLink())}
      data-testid="add-to-channel"
    >
      {t('channelButton')}
    </button>
  );
}
