'use client';

import { ChevronLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';

/** Spec 3: a back arrow on every inner screen next to the language choice. */
export function TopBar() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const router = useRouter();
  const inner =
    pathname !== '/' && !pathname.startsWith('/admin') && !pathname.startsWith('/sponsor');
  // Home carries the language pill in its own header (logo · language · avatar), so the whole
  // row would be empty space there.
  if (pathname === '/') return null;
  return (
    <div className="top-bar">
      {inner && (
        <button
          type="button"
          className="back-button"
          aria-label={t('back')}
          onClick={() => (window.history.length > 1 ? router.back() : router.push('/'))}
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
      )}
      <LanguageSwitcher />
    </div>
  );
}
