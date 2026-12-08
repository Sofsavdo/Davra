import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/** Footer links to the legal documents (TZ 10.2). */
export async function LegalLinks() {
  const t = await getTranslations('legal');
  return (
    <footer className="hint legal-links" data-testid="legal-links">
      <Link href="/legal/terms">{t('terms.title')}</Link> ·{' '}
      <Link href="/legal/privacy">{t('privacy.title')}</Link> ·{' '}
      <Link href="/legal/rules">{t('rules.title')}</Link>
    </footer>
  );
}
