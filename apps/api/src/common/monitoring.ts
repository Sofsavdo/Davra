import * as Sentry from '@sentry/node';

/**
 * Error monitoring (TZ 11). Off while SENTRY_DSN is empty. Nothing personal leaves the server:
 * cookies, headers, bodies, query strings, IPs and user objects are stripped before sending.
 */
let enabled = false;

export function scrubEvent<T extends Sentry.ErrorEvent>(event: T): T {
  if (event.request) {
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.data;
    delete event.request.query_string;
  }
  delete event.user;
  if (event.server_name) delete event.server_name;
  return event;
}

export function initMonitoring(opts: {
  dsn?: string;
  environment: string;
  release?: string;
  service: 'api' | 'worker';
}): boolean {
  if (!opts.dsn || enabled) return enabled;
  Sentry.init({
    dsn: opts.dsn,
    environment: opts.environment,
    release: opts.release,
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    initialScope: { tags: { service: opts.service } },
  });
  enabled = true;
  return true;
}

/** Reports an unexpected error; expected 4xx errors are never sent. Safe to call when disabled. */
export function reportError(error: unknown): void {
  if (enabled) Sentry.captureException(error);
}

export function flushMonitoring(timeoutMs = 2000): Promise<boolean> {
  return enabled ? Sentry.flush(timeoutMs) : Promise.resolve(true);
}
