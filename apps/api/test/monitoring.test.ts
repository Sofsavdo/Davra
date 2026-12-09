import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/node';
import { initMonitoring, reportError, scrubEvent } from '../src/common/monitoring';

describe('error monitoring', () => {
  it('stays off without a DSN and never throws', () => {
    expect(initMonitoring({ environment: 'test', service: 'api' })).toBe(false);
    expect(() => reportError(new Error('x'))).not.toThrow();
  });

  it('strips cookies, headers, bodies, query and user before an event leaves the server', () => {
    const event = {
      type: undefined,
      request: {
        url: 'https://davra.uz/api/v1/x',
        cookies: { davra_session: 's' },
        headers: { authorization: 'Bearer t' },
        data: { phone: '+998' },
        query_string: 'initData=abc',
      },
      user: { id: '1', ip_address: '1.2.3.4' },
      server_name: 'host',
    } as unknown as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.request).toEqual({ url: 'https://davra.uz/api/v1/x' });
    expect(out.user).toBeUndefined();
    expect(out.server_name).toBeUndefined();
  });
});
