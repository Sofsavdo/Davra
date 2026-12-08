'use client';

import { usePathname } from '@/i18n/navigation';

interface Art {
  icon: string;
  from: string;
  to: string;
  spark: [string, string, string];
}

const VIOLET = ['#5b4be7', '#8a5cf0'] as const;
const MINT = ['#12a58a', '#22c7a8'] as const;
const AMBER = ['#f08a00', '#ffb547'] as const;
const PINK = ['#d6409f', '#f472b6'] as const;
const BLUE = ['#2f6fe4', '#5aa0ff'] as const;

const art = (
  icon: string,
  [from, to]: readonly [string, string],
  spark: [string, string, string],
): Art => ({ icon, from, to, spark });

/** Placeholder illustrations (emoji on a gradient) until the owner supplies real art (Q101). */
const ROUTES: [string, Art][] = [
  ['/blitz', art('⏱️', BLUE, ['⚡', '✨', '❓'])],
  ['/word-top', art('🔤', MINT, ['✨', '📖', '⭐'])],
  ['/daily', art('⚡', AMBER, ['🔥', '✨', '🎯'])],
  ['/room', art('🎥', VIOLET, ['🎉', '✨', '👥'])],
  ['/reaction', art('🎯', PINK, ['⚡', '✨', '⏱️'])],
  ['/memory', art('🃏', VIOLET, ['✨', '🧠', '⭐'])],
  ['/predictions', art('🔮', VIOLET, ['✨', '🔮', '⭐'])],
  ['/regions', art('🗺️', MINT, ['🏆', '✨', '📍'])],
  ['/cards', art('🖼️', PINK, ['✨', '🎨', '⭐'])],
  ['/games', art('🎮', BLUE, ['🕹️', '✨', '⭐'])],
  ['/progress', art('🏅', AMBER, ['🏆', '✨', '⭐'])],
  ['/prizes', art('🎁', PINK, ['🎉', '✨', '⭐'])],
  ['/letters', art('💌', VIOLET, ['💜', '✨', '🌸'])],
  ['/l/', art('💌', VIOLET, ['💜', '✨', '🌸'])],
  ['/q/', art('💜', VIOLET, ['✨', '🎈', '⭐'])],
  ['/create', art('✨', VIOLET, ['💜', '🎈', '⭐'])],
  ['/start', art('👋', MINT, ['✨', '💜', '⭐'])],
  ['/recover', art('🔑', BLUE, ['✨', '🔒', '⭐'])],
  ['/legal', art('📜', BLUE, ['✨', '⚖️', '⭐'])],
  ['/recap', art('🎞️', AMBER, ['🎉', '✨', '⭐'])],
  ['/d/', art('⚔️', PINK, ['⚡', '✨', '🏆'])],
  ['/g/', art('👥', MINT, ['🎉', '✨', '🏆'])],
  ['/c/', art('🖼️', PINK, ['✨', '🎨', '⭐'])],
  ['/milestone', art('🏆', AMBER, ['🎉', '✨', '⭐'])],
];

/** A decorative band above the content of a screen (spec mockups use illustrations here). */
export function RouteArt() {
  const pathname = usePathname();
  const match = ROUTES.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix));
  if (!match) return null;
  const a = match[1];
  return (
    <div
      className="route-art"
      aria-hidden="true"
      style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }}
    >
      <span className="spark s1">{a.spark[0]}</span>
      <span className="spark s2">{a.spark[1]}</span>
      <span className="spark s3">{a.spark[2]}</span>
      <span className="art-icon">{a.icon}</span>
    </div>
  );
}
