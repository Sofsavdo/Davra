import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { verifyJwt } from '../jwt';
import { type AppRequest, type AuthUser } from '../request';

const BLOCKED_STATUSES = new Set(['blocked']);

/**
 * Verifies the Bearer access token and that the user may still act. Merged profiles and
 * revoked sessions are rejected even before the token expires.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService<EnvVars, true>,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: 'Missing access token' });
    }
    const result = verifyJwt(header.slice(7), this.config.get('JWT_SECRET', { infer: true }));
    if (!result.ok) {
      throw new UnauthorizedException({
        code: result.reason === 'expired' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
        message: 'Invalid access token',
      });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: result.claims.sid },
      select: {
        revokedAt: true,
        userId: true,
        user: { select: { status: true, isTelegramVerified: true } },
      },
    });
    if (!session || session.userId !== result.claims.sub || session.revokedAt) {
      throw new UnauthorizedException({
        code: 'SESSION_REVOKED',
        message: 'Session is no longer valid',
      });
    }
    if (session.user.status === 'merged') {
      throw new UnauthorizedException({
        code: 'PROFILE_MERGED',
        message: 'Profile was merged, sign in again',
      });
    }
    if (BLOCKED_STATUSES.has(session.user.status)) {
      throw new ForbiddenException({ code: 'USER_BLOCKED', message: 'Account is blocked' });
    }

    req.user = {
      id: result.claims.sub,
      sessionId: result.claims.sid,
      isTelegramVerified: session.user.isTelegramVerified,
    };
    return true;
  }
}

/** Only Telegram-verified users (prizes, vouchers, rewards — TZ 3.1, 6). Use after AuthGuard. */
@Injectable()
export class TelegramVerifiedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<AppRequest>().user;
    if (!user?.isTelegramVerified) {
      throw new ForbiddenException({
        code: 'TELEGRAM_REQUIRED',
        message: 'Connect Telegram to continue',
      });
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<AppRequest>().user;
  if (!user)
    throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: 'Not authenticated' });
  return user;
});

/**
 * Public routes that behave differently for a signed-in viewer (e.g. "you already answered").
 * A missing or invalid token never blocks the request (TZ 2.2: no gate before the first play).
 */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppRequest>();
    if (!req.headers.authorization) return true;
    try {
      await this.auth.canActivate(context);
    } catch {
      req.user = undefined;
    }
    return true;
  }
}

/** The signed-in viewer, or undefined on public routes. */
export const ViewerUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<AppRequest>().user,
);
