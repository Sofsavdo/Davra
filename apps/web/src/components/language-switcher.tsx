'use client';

import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { meApi } from '@/lib/api';
import { pickedLangThisVisit, rememberPickedLang, rememberProfileLang } from '@/lib/lang-pref';
import { useSession } from './session-provider';

const LANGUAGES = [
  { locale: 'uz', label: 'O‘zbekcha', code: 'UZ' },
  { locale: 'ru', label: 'Русский', code: 'RU' },
  { locale: 'en', label: 'English', code: 'EN' },
] as const;

/**
 * Compact language pill ("UZ ▾") with a small menu. The pick is saved on the profile (the bot uses
 * it too), and a signed-in person whose saved language differs from the page language is moved
 * there once per visit.
 */
export function LanguageSwitcher() {
  const t = useTranslations('nav');
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useSession();
  const applied = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // A shared test opens in its own language; the saved profile language must not fight that.
    // Nor may it fight a pick made during this visit (the profile update may still be on its way).
    if (applied.current || !me || pathname.startsWith('/q/') || pickedLangThisVisit()) return;
    applied.current = true;
    const saved = LANGUAGES.find((l) => l.locale === me.lang)?.locale;
    if (!saved) return;
    rememberProfileLang(saved);
    if (saved !== current) router.replace(pathname, { locale: saved });
  }, [me, current, pathname, router]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const active = LANGUAGES.find((l) => l.locale === current) ?? LANGUAGES[0];
  return (
    <div className="lang-menu" ref={root}>
      <button
        type="button"
        className="lang-pill"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={t('language')}
        onClick={() => setOpen((v) => !v)}
      >
        <Globe size={16} aria-hidden="true" />
        <span>{active.code}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <ul className="lang-list" role="menu">
          {LANGUAGES.map(({ locale, label }) => (
            <li key={locale} role="none">
              <Link
                role="menuitem"
                href={pathname}
                locale={locale}
                className={locale === current ? 'on' : undefined}
                aria-current={locale === current ? 'true' : undefined}
                onClick={() => {
                  applied.current = true;
                  setOpen(false);
                  rememberPickedLang(locale);
                  if (locale !== current)
                    void meApi.update({ lang: locale }).catch(() => undefined);
                }}
              >
                <span>{label}</span>
                {locale === current && <Check size={16} aria-hidden="true" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
