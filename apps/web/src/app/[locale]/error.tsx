'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';

/** Route-level error state: friendly message and a retry button. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('states');
  return (
    <main className="page">
      <div className="empty-state" role="alert" data-testid="error-state">
        <TriangleAlert size={36} aria-hidden="true" />
        <h1>{t('errorTitle')}</h1>
        <p className="hint">{t('errorText')}</p>
        <button type="button" className="primary" onClick={reset}>
          {t('retry')}
        </button>
      </div>
    </main>
  );
}
