'use client';

import * as Sentry from '@sentry/nextjs';
import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';

const RELOAD_KEY = 'davra.errorReloadAt';
const RELOAD_GAP_MS = 60_000;

/**
 * Route-level error state. A page that was open while a new version went live can crash because
 * its old scripts no longer match the new server (a stale Telegram webview keeps them for hours).
 * The first crash therefore reloads the page once; only a crash that survives a fresh load shows
 * the message, with the technical text for support.
 */
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('states');
  useEffect(() => {
    console.error(error);
    Sentry.captureException(error);
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
      if (Date.now() - last > RELOAD_GAP_MS) {
        window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // Storage can be blocked in some webviews: then the message and the button stay.
    }
  }, [error]);
  return (
    <main className="page">
      <div className="empty-state" role="alert" data-testid="error-state">
        <TriangleAlert size={36} aria-hidden="true" />
        <h1>{t('errorTitle')}</h1>
        <p className="hint">{t('errorText')}</p>
        <button
          type="button"
          className="primary"
          onClick={() => {
            reset();
            window.location.reload();
          }}
        >
          {t('retry')}
        </button>
        <details className="hint">
          <summary>{t('errorDetails')}</summary>
          <code data-testid="error-details">{error.message || error.name}</code>
        </details>
      </div>
    </main>
  );
}
