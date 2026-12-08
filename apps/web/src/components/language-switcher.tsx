'use client';

import { useLocale } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { meApi } from '@/lib/api';
import { useSession } from './session-provider';

const LANGUAGES = [
  { locale: 'uz', label: 'O‘zbekcha' },
  { locale: 'ru', label: 'Русский' },
  { locale: 'en', label: 'English' },
] as const;

/**
 * Always-visible language choice. The pick is saved on the profile (the bot uses it too), and a
 * signed-in person whose saved language differs from the page language is moved there once per visit.
 */
export function LanguageSwitcher() {
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useSession();
  const applied = useRef(false);

  useEffect(() => {
    // A shared test opens in its own language; the saved profile language must not fight that.
    if (applied.current || !me || pathname.startsWith('/q/')) return;
    applied.current = true;
    const saved = LANGUAGES.find((l) => l.locale === me.lang)?.locale;
    if (saved && saved !== current) router.replace(pathname, { locale: saved });
  }, [me, current, pathname, router]);

  return (
    <nav className="lang-switcher" aria-label="Language">
      {LANGUAGES.map(({ locale, label }) =>
        locale === current ? (
          <span key={locale} className="lang on" aria-current="true">
            {label}
          </span>
        ) : (
          <Link
            key={locale}
            href={pathname}
            locale={locale}
            className="lang"
            onClick={() => {
              applied.current = true;
              void meApi.update({ lang: locale }).catch(() => undefined);
            }}
          >
            {label}
          </Link>
        ),
      )}
    </nav>
  );
}
