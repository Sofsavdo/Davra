import * as Sentry from '@sentry/nextjs';

/**
 * Browser errors go to Sentry when NEXT_PUBLIC_SENTRY_DSN is set. No session replay, no tracing and
 * no personal data: URLs lose their query string (it can carry Telegram initData) and users are dropped.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 0,
    beforeSend: (event) => {
      if (event.request?.url) event.request.url = event.request.url.split(/[?#]/)[0];
      delete event.user;
      return event;
    },
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
