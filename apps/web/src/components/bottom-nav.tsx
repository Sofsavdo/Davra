'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { useSession } from './session-provider';

const ITEMS = [
  { key: 'home', href: '/', icon: '🏠' },
  { key: 'rating', href: '/regions', icon: '🏆' },
  { key: 'create', href: '/create', icon: '＋', create: true },
  { key: 'inbox', href: '/letters', icon: '💌' },
  { key: 'profile', href: '/progress', icon: '👤' },
] as const;

/** Screens that are "main tabs"; the bottom bar never shows inside a game or a friend-link flow. */
const TAB_PATHS = new Set<string>(['/', '/regions', '/letters', '/progress', '/cards', '/prizes']);

/** Spec 3.1: Bosh sahifa, Reyting, Yaratish, Xabarlar, Profil. Only for signed-in people on main tabs. */
export function BottomNav() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { status } = useSession();
  if (status !== 'signed-in' || !TAB_PATHS.has(pathname)) return null;
  return (
    <nav className="bottom-nav" aria-label={t('label')} data-testid="bottom-nav">
      {ITEMS.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          className={'create' in item ? 'create' : undefined}
          aria-current={pathname === item.href ? 'page' : undefined}
          data-testid={`nav-${item.key}`}
        >
          <span className="icon" aria-hidden="true">
            {item.icon}
          </span>
          <span>{t(item.key)}</span>
        </Link>
      ))}
    </nav>
  );
}
