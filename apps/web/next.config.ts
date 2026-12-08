import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// The browser calls the API on the same origin (/api/v1/...). In production a reverse proxy routes
// /api to the API; in development and e2e this rewrite does it. Same-origin keeps httpOnly cookies
// working inside Instagram/Telegram in-app browsers and avoids CORS preflights.
const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:4000';

/**
 * Content Security Policy (TZ 7). Scripts come only from this origin: Next.js needs inline bootstrap
 * scripts, which a nonce would cover but only by making every page dynamic, so `'unsafe-inline'` stays
 * and the other directives do the work: no foreign scripts, no plugins, no base-tag tricks, forms only to
 * ourselves, and framing only by Telegram. Partner games and ad slots are sandboxed https iframes.
 */
const dev = process.env.NODE_ENV !== 'production';
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://telegram.org`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' wss: https://*.sentry.io https://*.ingest.sentry.io${dev ? ' ws:' : ''}`,
  'frame-src https:',
  "media-src 'self' blob: https:",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://telegram.org",
].join('; ');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Baseline hardening (TZ 7, M11.2): the CSP above, nosniff, referrer policy, HSTS in production.
  // Only Telegram clients may frame the page, which stops clickjacking of the admin panel.
  async headers() {
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      { key: 'Content-Security-Policy', value: csp },
      ...(process.env.NODE_ENV === 'production'
        ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
        : []),
    ];
    return [{ source: '/:path*', headers: security }];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
  },
};

export default withNextIntl(nextConfig);
