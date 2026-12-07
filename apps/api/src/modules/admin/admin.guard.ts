import {
  type CallHandler,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  type NestInterceptor,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Observable, tap } from 'rxjs';
import { clientIp, readCookie } from '../../common/request';
import {
  ADMIN_COOKIE,
  ADMIN_CSRF_HEADER,
  ADMIN_TOTP_HEADER,
  type PermissionCode,
} from './admin.constants';
import { AdminAuthService } from './admin-auth.service';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';

const PERMISSIONS_KEY = 'admin:permissions';
const REAUTH_KEY = 'admin:reauth';
const ALLOW_PASSWORD_CHANGE_KEY = 'admin:allow-must-change';

/** Requires every listed permission. A handler without it only needs a signed-in admin. */
export const Permissions = (...codes: PermissionCode[]) => SetMetadata(PERMISSIONS_KEY, codes);
/** Critical action: a fresh TOTP code in the `X-Admin-Totp` header is required (TZ 8.2). */
export const RequireReauth = () => SetMetadata(REAUTH_KEY, true);
/** Lets an admin who must change the password still reach this handler. */
export const AllowPasswordChange = () => SetMetadata(ALLOW_PASSWORD_CHANGE_KEY, true);

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AdminPrincipal =>
    ctx.switchToHttp().getRequest<AdminRequest>().admin!,
);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Admin session (httpOnly cookie) + CSRF header + permissions + optional second confirmation.
 * Failed permission checks are written to the security log.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AdminAuthService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const targets = [context.getHandler(), context.getClass()];
    const required =
      this.reflector.getAllAndOverride<PermissionCode[] | undefined>(PERMISSIONS_KEY, targets) ??
      [];
    const reauth =
      this.reflector.getAllAndOverride<boolean | undefined>(REAUTH_KEY, targets) ?? false;
    const allowChange =
      this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_PASSWORD_CHANGE_KEY, targets) ??
      false;

    const token = readCookie(req, ADMIN_COOKIE);
    const admin = token ? await this.auth.authenticate(token) : null;
    if (!admin) {
      throw new UnauthorizedException({
        code: 'ADMIN_AUTH_REQUIRED',
        message: 'Sign in to the admin panel',
      });
    }
    // A cross-site form cannot set a custom header, which together with SameSite=Strict stops CSRF.
    if (!SAFE_METHODS.has(req.method) && req.headers[ADMIN_CSRF_HEADER] !== '1') {
      throw new ForbiddenException({ code: 'ADMIN_CSRF', message: 'Missing CSRF header' });
    }
    req.admin = admin;

    if (admin.mustChangePassword && !allowChange) {
      throw new ForbiddenException({
        code: 'ADMIN_PASSWORD_CHANGE_REQUIRED',
        message: 'Change your password first',
      });
    }
    const missing = required.filter((code) => !admin.permissions.has(code));
    if (missing.length > 0) {
      await this.audit.security('admin.forbidden', {
        adminId: admin.id,
        email: admin.email,
        ip: clientIp(req),
        detail: { method: req.method, path: req.path, missing },
      });
      throw new ForbiddenException({
        code: 'ADMIN_FORBIDDEN',
        message: 'You do not have permission',
      });
    }
    if (reauth) {
      const header = req.headers[ADMIN_TOTP_HEADER];
      await this.auth.confirmTotp(admin.id, typeof header === 'string' ? header.trim() : undefined);
    }
    return true;
  }
}

/** Every mutating admin request leaves an audit row; handlers add before/after themselves. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    return next.handle().pipe(
      tap(() => {
        if (!req.admin || SAFE_METHODS.has(req.method) || req.auditRecorded) return;
        void this.audit
          .record(req, {
            action: `${req.method} ${req.route?.path ?? req.path}`,
            targetType: 'http',
            targetId: String(req.params?.id ?? req.params?.key ?? '') || undefined,
          })
          .catch(() => undefined);
      }),
    );
  }
}
