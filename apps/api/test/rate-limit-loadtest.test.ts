import { afterEach, describe, expect, it } from 'vitest';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { RateLimit, RateLimitGuard } from '../src/common/rate-limit/rate-limit';

class Handler {
  @RateLimit({ name: 't.ip', limit: 1, windowSec: 60, by: 'ip' })
  byIp(): void {}
}

const ctx = (header?: string): ExecutionContext => {
  const req = { headers: header ? { 'x-load-test': header } : {}, ip: '1.1.1.1' };
  return {
    getHandler: () => Handler.prototype.byIp,
    getClass: () => Handler,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({ setHeader: () => undefined }),
    }),
  } as unknown as ExecutionContext;
};

describe('load-test bypass of per-IP limits', () => {
  const secret = 's'.repeat(32);
  afterEach(() => delete process.env.LOAD_TEST_TOKEN);
  const make = () => {
    const counts = new Map<string, number>();
    const redis = {
      multi: () => ({
        incr: (k: string) => {
          counts.set(k, (counts.get(k) ?? 0) + 1);
          return {
            expire: () => ({
              exec: async () => [
                [null, counts.get(k)],
                [null, 1],
              ],
            }),
          };
        },
      }),
    };
    return new RateLimitGuard(new Reflector(), redis as never);
  };

  it('limits normally without the secret', async () => {
    process.env.LOAD_TEST_TOKEN = secret;
    const guard = make();
    await guard.canActivate(ctx());
    await expect(guard.canActivate(ctx('wrong'))).rejects.toBeTruthy();
  });

  it('skips per-IP rules only with the right secret', async () => {
    process.env.LOAD_TEST_TOKEN = secret;
    const guard = make();
    for (let i = 0; i < 5; i += 1) expect(await guard.canActivate(ctx(secret))).toBe(true);
  });

  it('is off when no secret is configured', async () => {
    const guard = make();
    await guard.canActivate(ctx('anything'));
    await expect(guard.canActivate(ctx('anything'))).rejects.toBeTruthy();
  });
});
