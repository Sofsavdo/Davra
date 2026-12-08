'use client';

import { Gamepad2, House, Mail, Plus, Sparkles, User } from 'lucide-react';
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
  const { status } = useSession();
  if (pathname.startsWith('/admin') || pathname.startsWith('/sponsor')) return null;
  const signedIn = status === 'signed-in';
  return (
    <aside className="desk-side" data-testid="desktop-sidebar">
      <Link href="/" className="desk-brand">
        <Sparkles size={26} aria-hidden="true" />
        <span className="lbl">{th('title')}</span>
      </Link>
      <nav className="desk-nav" aria-label={t('label')}>
        {ITEMS.filter((i) => signedIn || i.key === 'home' || i.key === 'play').map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={pathname === item.href ? 'page' : undefined}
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
        <LanguageSwitcher />
      </div>
    </aside>
  );
}
