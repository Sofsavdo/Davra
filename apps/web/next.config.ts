import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// The browser calls the API on the same origin (/api/v1/...). In production a reverse proxy routes
// /api to the API; in development and e2e this rewrite does it. Same-origin keeps httpOnly cookies
// working inside Instagram/Telegram in-app browsers and avoids CORS preflights.
const apiOrigin = process.env.API_ORIGIN ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
  },
};

export default withNextIntl(nextConfig);
