import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { type ReactNode } from 'react';
import { BootSkeleton } from '@/components/boot-skeleton';
import { BottomNav } from '@/components/bottom-nav';
import { OfflineBanner } from '@/components/offline-banner';
import { DesktopSidebar } from '@/components/desktop-sidebar';
import { LegalLinks } from '@/components/legal-links';
import { RouteArt } from '@/components/route-art';
import { ScrollToTop } from '@/components/scroll-to-top';
import { TopBar } from '@/components/top-bar';
import { SessionProvider } from '@/components/session-provider';
import { StartParamRouter } from '@/components/start-param-router';
import { TelegramBackButton } from '@/components/telegram-back-button';
import { routing } from '@/i18n/routing';
import { Manrope, Unbounded } from 'next/font/google';
import './globals.css';
import './theme.css';

// Display face for headings and numbers, a warm grotesk for text; both cover Uzbek Latin and Cyrillic.
const display = Unbounded({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-display',
  display: 'block',
});
const body = Manrope({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-body',
  display: 'block',
});

/**
 * Runs before anything paints. Inside Telegram it starts the Web Apps script at once (not after
 * hydration), so `ready()` and the night frame colours land early and Telegram's own white loading
 * screen is replaced by ours as soon as possible.
 */
const TELEGRAM_BOOT = `(function(){try{var h=location.hash.indexOf('tgWebAppData')>-1;if(h)sessionStorage.setItem('davra.miniApp','1');if(!h&&sessionStorage.getItem('davra.miniApp')!=='1')return;var s=document.createElement('script');s.id='tg-sdk';s.src='https://telegram.org/js/telegram-web-app.js';s.async=true;s.onload=function(){var w=window.Telegram&&window.Telegram.WebApp;if(!w)return;try{w.ready();w.expand();w.setHeaderColor&&w.setHeaderColor('#0d0b1f');w.setBackgroundColor&&w.setBackgroundColor('#0d0b1f');w.setBottomBarColor&&w.setBottomBarColor('#0d0b1f');}catch(e){}};document.head.appendChild(s);}catch(e){}})();`;

/** Paints the night background with the very first byte of HTML, before any stylesheet arrives. */
const FIRST_PAINT = 'html,body{background:#0d0b1f;color:#f4f1ff}';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta' });
  return {
    metadataBase: new URL(process.env.WEB_BASE_URL ?? 'http://localhost:3000'),
    title: t('title'),
    description: t('description'),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={locale} className={`${display.variable} ${body.variable}`} data-session="loading">
      <head>
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content="#0d0b1f" />
        <style dangerouslySetInnerHTML={{ __html: FIRST_PAINT }} />
        <script dangerouslySetInnerHTML={{ __html: TELEGRAM_BOOT }} />
      </head>
      <body>
        <NextIntlClientProvider>
          <SessionProvider>
            <StartParamRouter />
            <TelegramBackButton />
            <ScrollToTop />
            <OfflineBanner />
            <DesktopSidebar />
            <div className="app-main">
              <TopBar />
              <RouteArt />
              <BootSkeleton />
              {children}
              <LegalLinks />
            </div>
            <BottomNav />
          </SessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
