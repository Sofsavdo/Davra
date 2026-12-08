import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Skip API routes, share cards, Next internals and files with an extension.
  matcher: ['/((?!api|card/|_next|_vercel|.*\\..*).*)'],
};
