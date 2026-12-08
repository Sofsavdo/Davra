import * as Sentry from '@sentry/nextjs';

/** Server-side Next.js errors go to Sentry when NEXT_PUBLIC_SENTRY_DSN is set. */
export function register(): void {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0,
    beforeSend: (event) => {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.data;
        delete event.request.query_string;
      }
      delete event.user;
      return event;
    },
  });
}

export const onRequestError = Sentry.captureRequestError;
