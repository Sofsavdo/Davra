import { type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './helpers/app';

describe('metrics endpoint (M11.3)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('is off without a token, token-protected with one, and exposes queue depth', async () => {
    const http = () => request(app.getHttpServer());
    await http().get('/api/v1/metrics').expect(404);

    const config = app.get(ConfigService);
    const original = config.get.bind(config);
    config.get = ((key: string, opts?: unknown) =>
      key === 'METRICS_TOKEN'
        ? 'test-metrics-token-123'
        : original(key, opts as never)) as typeof config.get;
    try {
      await http().get('/api/v1/metrics').expect(401);
      await http().get('/api/v1/health').expect(200);
      const res = await http()
        .get('/api/v1/metrics')
        .set('Authorization', 'Bearer test-metrics-token-123')
        .expect(200);
      expect(res.text).toMatch(/davra_http_requests_total\{method="GET",status="2xx"\} \d+/);
      expect(res.text).toContain('davra_http_request_duration_seconds_bucket{le="+Inf"}');
      expect(res.text).toContain('davra_queue_jobs{queue="notifications",state="failed"}');
      expect(res.text).toContain('davra_process_uptime_seconds');
    } finally {
      config.get = original as typeof config.get;
    }
  });
});
