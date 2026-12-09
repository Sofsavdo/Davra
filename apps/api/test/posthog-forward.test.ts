import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from '../src/modules/analytics/analytics.service';

describe('PostHog forwarding', () => {
  afterEach(() => vi.unstubAllGlobals());

  const make = (key?: string) => {
    const prisma = { analyticsEvent: { create: vi.fn().mockResolvedValue({}) } };
    const config = {
      get: (k: string) => ({ POSTHOG_API_KEY: key, POSTHOG_HOST: 'https://ph.test/' })[k],
    };
    return {
      prisma,
      service: new AnalyticsService(prisma as never, config as never),
    };
  };

  it('sends an event with an opaque id and no personal fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    const { service } = make('phc_key');
    await service.record('letter_created' as never, { userId: 'u-1', props: { game: 'biz' } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://ph.test/capture/');
    expect(JSON.parse(init.body)).toMatchObject({
      api_key: 'phc_key',
      distinct_id: 'u-1',
      properties: { game: 'biz', platform: 'server' },
    });
  });

  it('does nothing without a key and survives a PostHog outage', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('down'));
    vi.stubGlobal('fetch', fetchMock);
    await make().service.record('letter_created' as never);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(make('k').service.record('letter_created' as never)).resolves.toBeUndefined();
  });
});
