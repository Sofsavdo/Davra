import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// The browser calls the API on the same origin (/api/v1/...). In production a reverse proxy routes
// /api to the API; in development and e2e this rewrite does it. Same-origin keeps httpOnly cookies
// working inside Instagram/Telegram in-app browsers and avoids CORS preflights.
const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:4000';

// Names this build in the browser: the local data cache (lib/query.ts) drops what an older
// version of the app stored, so a deploy never shows removed parts first.
const buildId = process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT ?? String(Date.now());

const nextConfig: NextConfig = {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_BUILD_ID: buildId.slice(0, 12) },
  poweredByHeader: false,
  // Baseline hardening (TZ 7, M11.2). The page may be framed only by Telegram clients (Mini App) and
  // itself, which stops clickjacking of the admin panel. A full script CSP needs nonces and a design
  // pass first (docs/progress.md, M11.2); partner-game iframes are sandboxed instead.
  async headers() {
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
      {
        key: 'Content-Security-Policy',
        value:
          "base-uri 'self'; object-src 'none'; form-action 'self'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org https://telegram.org",
      },
      ...(process.env.NODE_ENV === 'production'
        ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
        : []),
    ];
    return [
      { source: '/:path*', headers: security },
      // Generated art is fetched on every screen. With the default `max-age=0` each view re-asked
      // the server (a round trip to the US region) and pictures appeared after the page. Replaced
      // art must get a new file name; a week is the longest anyone keeps an old picture.
      {
        source: '/art/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' },
        ],
      },
    ];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
  },
};

export default withNextIntl(nextConfig);
