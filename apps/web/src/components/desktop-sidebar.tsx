'use client';

import { Gamepad2, House, Mail, Plus, User } from 'lucide-react';
import { BrandMark } from './brand-mark';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';
import { useSession } from './session-provider';

const ITEMS = [
  { key: 'home', href: '/', Icon: House },
  { key: 'play', href: '/play', Icon: Gamepad2 },
  { key: 'inbox', href: '/letters', Icon: Mail },
  { key: 'profile', href: '/progress', Icon: User },
] as const;

/**
 * Desktop shell (≥1024 px): a left sidebar with the brand, navigation, the create button and the
 * language switch. Phones keep the bottom bar; this component is hidden by CSS below 1024 px.
 */
export function DesktopSidebar() {
  const t = useTranslations('nav');
  const th = useTranslations('home');
  const pathname = usePathname();
  const { status, me } = useSession();
  if (pathname.startsWith('/admin') || pathname.startsWith('/sponsor')) return null;
  const signedIn = status === 'signed-in';
  return (
    <aside className="desk-side" data-testid="desktop-sidebar">
      <Link href="/" className="desk-brand">
        <BrandMark size={34} id="bm-side" />
        <span className="lbl">{th('title')}</span>
      </Link>
      <nav className="desk-nav" aria-label={t('label')}>
        {ITEMS.filter((i) => signedIn || i.key === 'home' || i.key === 'play').map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={
              item.href === '/'
                ? pathname === '/'
                  ? 'page'
                  : undefined
                : pathname.startsWith(item.href)
                  ? 'page'
                  : undefined
            }
          >
            <item.Icon size={20} aria-hidden="true" />
            <span className="lbl">{t(item.key)}</span>
          </Link>
        ))}
      </nav>
      <Link
        className="button primary desk-create"
        href={signedIn ? '/create' : '/start'}
        aria-label={signedIn ? t('create') : th('start')}
      >
        <Plus size={18} aria-hidden="true" />
        <span className="lbl">{signedIn ? t('create') : th('start')}</span>
      </Link>
      <div className="desk-foot">
        {signedIn && me && (
          <Link className="desk-me" href="/progress">
            <span className="avatar" aria-hidden="true">
              {me.displayName.trim().charAt(0).toUpperCase()}
            </span>
            <span className="lbl">{me.displayName}</span>
          </Link>
        )}
        <LanguageSwitcher />
      </div>
    </aside>
  );
}
