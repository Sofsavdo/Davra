'use client';

import { Ban } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Shown instead of the app when staff blocked the account (admin panel → Users, TZ 7.1, 8.2.2).
 */
export function BlockedScreen() {
  const t = useTranslations('session.blocked');
  return (
    <main className="page stack blocked-screen" data-testid="blocked-screen" role="alert">
      <Ban size={40} aria-hidden="true" />
      <h1>{t('title')}</h1>
      <p>{t('text')}</p>
    </main>
  );
}
