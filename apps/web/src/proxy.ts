import createMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { LANG_COOKIE } from './lib/lang-pref';
import { startParamRoute } from './lib/start-route';

const intl = createMiddleware(routing);
const PREFIXED = new RegExp(`^/(${routing.locales.join('|')})(/|$)`);
const SHORT = /^(\/(?:ru|en))?\/s\/([A-Za-z0-9_-]{1,64})$/;

/**
 * Opens a returning person's own language on the server (the switcher and the profile keep the
 * cookie), so the page is never drawn in Uzbek first and then redirected in the browser.
 * Uzbek pages have no prefix; a shared test (`/q/...`) always opens in its own language.
 */
export default function proxy(req: NextRequest) {
  const lang = req.cookies.get(LANG_COOKIE)?.value;
  const { pathname } = req.nextUrl;
  // Short share link for Instagram and other apps (`/s/<payload>`, TZ 2.2): it opens the shared
  // object in the browser with `ref` and `src`, so a friend without Telegram can still play.
  const short = SHORT.exec(pathname);
  if (short) {
    const target = startParamRoute(short[2]);
    const prefix = short[1] ?? '';
    return NextResponse.redirect(
      new URL(target ? `${prefix}${target}` : `${prefix}/`, req.url),
      307,
    );
  }
  if (
    lang &&
    lang !== routing.defaultLocale &&
    (routing.locales as readonly string[]).includes(lang) &&
    !PREFIXED.test(pathname) &&
    !pathname.startsWith('/q/')
  ) {
    const url = req.nextUrl.clone();
    url.pathname = `/${lang}${pathname === '/' ? '' : pathname}`;
    return NextResponse.redirect(url, 307);
  }
  const res = intl(req);
  // The HTML document itself is never kept by a browser, webview or proxy: Telegram's webview was
  // seen showing an old version of a page (parts already removed) until a manual refresh. Pages
  // stay prerendered on the server; in-app navigation (RSC requests) keeps its own cache.
  if (!req.headers.has('rsc') && req.headers.get('sec-fetch-dest') !== 'empty') {
    res.headers.set('Cache-Control', 'no-store, must-revalidate');
  }
  return res;
}

export const config = {
  // Skip API routes, share cards, Next internals and files with an extension.
  matcher: ['/((?!api|card/|_next|_vercel|.*\\..*).*)'],
};
