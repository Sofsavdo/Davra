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
import { routing } from '@/i18n/routing';
import { Manrope, Unbounded } from 'next/font/google';
import './globals.css';
import './theme.css';

// Display face for headings and numbers, a warm grotesk for text; both cover Uzbek Latin and Cyrillic.
const display = Unbounded({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-display',
  display: 'swap',
});
const body = Manrope({
  subsets: ['latin', 'latin-ext', 'cyrillic'],
  variable: '--font-body',
  display: 'swap',
});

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
      <body>
        <NextIntlClientProvider>
          <SessionProvider>
            <StartParamRouter />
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
