import createMiddleware from 'next-intl/middleware';
import { type NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';
import { LANG_COOKIE } from './lib/lang-pref';

const intl = createMiddleware(routing);
const PREFIXED = new RegExp(`^/(${routing.locales.join('|')})(/|$)`);

/**
 * Opens a returning person's own language on the server (the switcher and the profile keep the
 * cookie), so the page is never drawn in Uzbek first and then redirected in the browser.
 * Uzbek pages have no prefix; a shared test (`/q/...`) always opens in its own language.
 */
export default function proxy(req: NextRequest) {
  const lang = req.cookies.get(LANG_COOKIE)?.value;
  const { pathname } = req.nextUrl;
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
