import { SearchX } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/** 404 state. */
export default async function NotFound() {
  const t = await getTranslations('states');
  return (
    <main className="page">
      <div className="empty-state" data-testid="not-found-state">
        <SearchX size={36} aria-hidden="true" />
        <h1>{t('notFoundTitle')}</h1>
        <p className="hint">{t('notFoundText')}</p>
        <Link className="button primary" href="/">
          {t('goHome')}
        </Link>
      </div>
    </main>
  );
}
