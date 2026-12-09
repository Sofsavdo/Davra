import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module';
import { type AppRequest, clientIp } from '../request';

/**
 * A fixed-window limit (TZ 7.3: by IP, user and endpoint). `by: 'user'` falls back to the IP
 * when the request is anonymous, so a limit can never be skipped by not logging in.
 * `by: 'device'` keys on the `deviceId` in the body (falling back to the IP): mobile carriers put
 * thousands of people behind one IP (CGNAT, Q35), so per-IP limits on sign-in paths stay high and
 * the tight limit is per device.
 */
export interface RateLimitRule {
  name: string;
  limit: number;
  windowSec: number;
  by: 'ip' | 'user' | 'device';
}

const DEVICE_ID = /^[A-Za-z0-9-]{8,64}$/;

function subjectOf(rule: RateLimitRule, req: AppRequest): string {
  if (rule.by === 'user' && req.user) return `u:${req.user.id}`;
  if (rule.by === 'device') {
    const id = (req.body as { deviceId?: unknown } | undefined)?.deviceId;
    if (typeof id === 'string' && DEVICE_ID.test(id)) return `d:${id}`;
  }
  return `ip:${clientIp(req)}`;
}

const RATE_LIMIT_RULES = 'rate-limit:rules';

export const RateLimit = (...rules: RateLimitRule[]) => SetMetadata(RATE_LIMIT_RULES, rules);

export class RateLimitedException extends HttpException {
  constructor(retryAfterSec: number) {
    super(
      { code: 'RATE_LIMITED', message: 'Too many requests', details: { retryAfterSec } },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rules = this.reflector.getAllAndOverride<RateLimitRule[] | undefined>(RATE_LIMIT_RULES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!rules?.length) return true;

    const req = context.switchToHttp().getRequest<AppRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    const nowSec = Math.floor(Date.now() / 1000);

    // Load tests (infra/load) run from one IP: with the shared secret they skip the per-IP and per-device rules only.
    const loadTest = this.isLoadTest(req);
    for (const rule of rules) {
      if (loadTest && rule.by !== 'user') continue;
      const subject = subjectOf(rule, req);
      const windowStart = nowSec - (nowSec % rule.windowSec);
      const key = `rl:${rule.name}:${subject}:${windowStart}`;
      const [[, count]] = (await this.redis
        .multi()
        .incr(key)
        .expire(key, rule.windowSec + 1)
        .exec()) as [[Error | null, number], [Error | null, number]];
      if (count > rule.limit) {
        const retryAfterSec = windowStart + rule.windowSec - nowSec;
        res.setHeader('Retry-After', String(retryAfterSec));
        throw new RateLimitedException(retryAfterSec);
      }
    }
    return true;
  }

  /** Off unless LOAD_TEST_TOKEN (24+ chars) is set on staging; compared in constant time. */
  private isLoadTest(req: AppRequest): boolean {
    const secret = process.env.LOAD_TEST_TOKEN;
    const sent = req.headers['x-load-test'];
    if (!secret || secret.length < 24 || typeof sent !== 'string') return false;
    const a = Buffer.from(sent);
    const b = Buffer.from(secret);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
