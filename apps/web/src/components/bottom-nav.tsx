'use client';

import { Gamepad2, House, Mail, Plus, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { useSession } from './session-provider';

const ITEMS = [
  { key: 'home', href: '/', Icon: House },
  { key: 'play', href: '/play', Icon: Gamepad2 },
  { key: 'create', href: '/create', Icon: Plus, create: true },
  { key: 'inbox', href: '/letters', Icon: Mail },
  { key: 'profile', href: '/progress', Icon: User },
] as const;

/** Screens that are "main tabs"; the bottom bar never shows inside a game or a friend-link flow. */
const TAB_PATHS = new Set<string>([
  '/',
  '/play',
  '/regions',
  '/letters',
  '/progress',
  '/cards',
  '/prizes',
]);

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
            <item.Icon size={22} strokeWidth={2.2} />
          </span>
          <span>{t(item.key)}</span>
        </Link>
      ))}
    </nav>
  );
}
