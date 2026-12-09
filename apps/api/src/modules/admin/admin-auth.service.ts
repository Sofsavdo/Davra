import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { pepperedHash, randomToken } from '../../common/crypto';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import {
  ADMIN_IDLE_TIMEOUT_MS,
  ADMIN_LOCK_MS,
  ADMIN_MAX_FAILED_LOGINS,
  ADMIN_SESSION_TTL_MS,
} from './admin.constants';
import { type AdminPrincipal } from './admin.types';
import { AuditService } from './audit.service';
import { DUMMY_PASSWORD_HASH, hashPassword, passwordProblem, verifyPassword } from './password';
import { decryptSecret, encryptSecret, newTotpSecret, totpUri, verifyTotp } from './totp';

const CHALLENGE_TTL_SEC = 300;
const CHALLENGE_MAX_ATTEMPTS = 5;

interface Challenge {
  adminId: string;
  /** Plain TOTP secret during enrolment (kept only in Redis for 5 minutes). */
  enrollSecretEnc?: string;
}

export interface LoginStep {
  /** `session`: 2FA is switched off (ADMIN_REQUIRE_2FA=false), the password alone signs in. */
  step: 'totp' | 'enroll' | 'session';
  challenge: string;
  session?: SessionInfo;
  enroll?: { secret: string; otpauthUrl: string };
}

export interface SessionInfo {
  token: string;
  expiresAt: Date;
  admin: AdminSummary;
}

export interface AdminSummary {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  mustChangePassword: boolean;
  sponsorId: string | null;
}

function invalidCredentials(): UnauthorizedException {
  return new UnauthorizedException({
    code: 'ADMIN_INVALID_CREDENTIALS',
    message: 'E-mail or password is wrong',
  });
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private get pepper(): string {
    return this.config.get('TOKEN_PEPPER', { infer: true });
  }

  private async loginEvent(
    email: string,
    success: boolean,
    ctx: { ip?: string; userAgent?: string },
    adminId?: string,
    reason?: string,
  ): Promise<void> {
    await this.prisma.adminLoginEvent.create({
      data: { adminId, email, success, reason, ip: ctx.ip, userAgent: ctx.userAgent },
    });
    if (!success) {
      await this.audit.security('admin.login_failed', {
        adminId,
        email,
        ip: ctx.ip,
        detail: { reason },
      });
    }
  }

  /** Step 1: password. 2FA is mandatory, so an admin without TOTP is enrolled before getting in. */
  async login(
    emailInput: string,
    password: string,
    ctx: { ip?: string; userAgent?: string },
    now = new Date(),
  ): Promise<LoginStep> {
    const email = emailInput.trim().toLowerCase();
    const admin = await this.prisma.adminUser.findUnique({ where: { email } });
    if (!admin) {
      await verifyPassword(password, DUMMY_PASSWORD_HASH); // equalize timing
      await this.loginEvent(email, false, ctx, undefined, 'unknown_email');
      throw invalidCredentials();
    }
    if (admin.status !== 'active') {
      await this.loginEvent(email, false, ctx, admin.id, 'disabled');
      throw invalidCredentials();
    }
    if (admin.lockedUntil && admin.lockedUntil > now) {
      await this.loginEvent(email, false, ctx, admin.id, 'locked');
      throw new HttpException(
        { code: 'ADMIN_LOCKED', message: 'Too many failed attempts' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!(await verifyPassword(password, admin.passwordHash))) {
      await this.registerFailure(admin.id, admin.failedLogins, now);
      await this.loginEvent(email, false, ctx, admin.id, 'bad_password');
      throw invalidCredentials();
    }

    if (!this.config.get('ADMIN_REQUIRE_2FA', { infer: true })) {
      const session = await this.openSession(admin.id, admin.email, ctx, now);
      return { step: 'session', challenge: '', session };
    }

    const challenge = randomToken(24);
    if (admin.totpEnabledAt && admin.totpSecretEnc) {
      await this.putChallenge(challenge, { adminId: admin.id });
      return { step: 'totp', challenge };
    }
    const secret = newTotpSecret();
    await this.putChallenge(challenge, {
      adminId: admin.id,
      enrollSecretEnc: encryptSecret(secret, this.pepper),
    });
    return {
      step: 'enroll',
      challenge,
      enroll: { secret, otpauthUrl: totpUri(admin.email, secret) },
    };
  }

  private async registerFailure(adminId: string, previous: number, now: Date): Promise<void> {
    const failed = previous + 1;
    const lock = failed >= ADMIN_MAX_FAILED_LOGINS;
    await this.prisma.adminUser.update({
      where: { id: adminId },
      data: {
        failedLogins: lock ? 0 : failed,
        lockedUntil: lock ? new Date(now.getTime() + ADMIN_LOCK_MS) : undefined,
      },
    });
  }

  private async putChallenge(token: string, data: Challenge): Promise<void> {
    await this.redis.set(`admin:challenge:${token}`, JSON.stringify(data), 'EX', CHALLENGE_TTL_SEC);
  }

  /** Step 2: the TOTP code (and, on first sign-in, the code that proves the authenticator works). */
  async verifyChallenge(
    challenge: string,
    code: string,
    ctx: { ip?: string; userAgent?: string },
    now = new Date(),
  ): Promise<SessionInfo> {
    const key = `admin:challenge:${challenge}`;
    const attempts = await this.redis.incr(`${key}:attempts`);
    await this.redis.expire(`${key}:attempts`, CHALLENGE_TTL_SEC);
    const raw = await this.redis.get(key);
    if (!raw || attempts > CHALLENGE_MAX_ATTEMPTS) {
      await this.redis.del(key);
      throw new UnauthorizedException({
        code: 'ADMIN_CHALLENGE_EXPIRED',
        message: 'Sign in again',
      });
    }
    const data = JSON.parse(raw) as Challenge;
    const admin = await this.prisma.adminUser.findUnique({ where: { id: data.adminId } });
    if (!admin || admin.status !== 'active') {
      throw new UnauthorizedException({
        code: 'ADMIN_CHALLENGE_EXPIRED',
        message: 'Sign in again',
      });
    }

    const secret = data.enrollSecretEnc
      ? decryptSecret(data.enrollSecretEnc, this.pepper)
      : decryptSecret(admin.totpSecretEnc ?? '', this.pepper);
    const checked = verifyTotp(secret, code);
    if (!checked.valid || !(await this.claimTimeStep(admin.id, checked.timeStep))) {
      await this.loginEvent(admin.email, false, ctx, admin.id, 'bad_totp');
      throw new UnauthorizedException({ code: 'ADMIN_TOTP_INVALID', message: 'The code is wrong' });
    }
    await this.redis.del(key, `${key}:attempts`);

    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: {
        failedLogins: 0,
        lockedUntil: null,
        lastLoginAt: now,
        ...(data.enrollSecretEnc
          ? { totpSecretEnc: encryptSecret(secret, this.pepper), totpEnabledAt: now }
          : {}),
      },
    });
    if (data.enrollSecretEnc) {
      await this.audit.security('admin.totp_enrolled', {
        adminId: admin.id,
        email: admin.email,
        ip: ctx.ip,
      });
    }

    return this.openSession(admin.id, admin.email, ctx, now);
  }

  private async openSession(
    adminId: string,
    email: string,
    ctx: { ip?: string; userAgent?: string },
    now: Date,
  ): Promise<SessionInfo> {
    await this.prisma.adminUser.update({
      where: { id: adminId },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now },
    });
    const token = randomToken(32);
    const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_MS);
    await this.prisma.adminSession.create({
      data: {
        adminId: adminId,
        tokenHash: pepperedHash(this.pepper, token),
        ip: ctx.ip,
        userAgent: ctx.userAgent,
        expiresAt,
      },
    });
    await this.loginEvent(email, true, ctx, adminId);
    return { token, expiresAt, admin: await this.summary(adminId) };
  }

  /** A TOTP time step can be used once, so a captured code cannot be replayed. */
  async claimTimeStep(adminId: string, timeStep: number | undefined): Promise<boolean> {
    if (timeStep === undefined) return false;
    const ok = await this.redis.set(`admin:totp:${adminId}:${timeStep}`, '1', 'EX', 120, 'NX');
    return ok === 'OK';
  }

  /** Re-checks a fresh TOTP code for critical actions (TZ 8.2: second confirmation). */
  async confirmTotp(adminId: string, code: string | undefined): Promise<void> {
    if (!this.config.get('ADMIN_REQUIRE_2FA', { infer: true })) return;
    if (!code) {
      throw new ForbiddenException({ code: 'REAUTH_REQUIRED', message: 'Enter your 2FA code' });
    }
    const admin = await this.prisma.adminUser.findUnique({ where: { id: adminId } });
    if (!admin?.totpSecretEnc) {
      throw new ForbiddenException({ code: 'REAUTH_REQUIRED', message: 'Enter your 2FA code' });
    }
    const checked = verifyTotp(decryptSecret(admin.totpSecretEnc, this.pepper), code);
    if (!checked.valid || !(await this.claimTimeStep(adminId, checked.timeStep))) {
      await this.audit.security('admin.reauth_failed', { adminId, email: admin.email });
      throw new ForbiddenException({ code: 'REAUTH_INVALID', message: 'The code is wrong' });
    }
  }

  async summary(adminId: string): Promise<AdminSummary> {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({
      where: { id: adminId },
      include: { roles: { include: { role: { include: { permissions: true } } } } },
    });
    const permissions = new Set(
      admin.roles.flatMap((r) => r.role.permissions.map((p) => p.permissionCode)),
    );
    return {
      id: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      roles: admin.roles.map((r) => r.role.code),
      permissions: [...permissions].sort(),
      mustChangePassword: admin.mustChangePassword,
      sponsorId: admin.sponsorId,
    };
  }

  /** Resolves a cookie value to a principal, enforcing absolute expiry and idle timeout. */
  async authenticate(token: string, now = new Date()): Promise<AdminPrincipal | null> {
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: pepperedHash(this.pepper, token) },
      include: { admin: true },
    });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      now.getTime() - session.lastSeenAt.getTime() > ADMIN_IDLE_TIMEOUT_MS ||
      session.admin.status !== 'active'
    ) {
      return null;
    }
    if (now.getTime() - session.lastSeenAt.getTime() > 60_000) {
      await this.prisma.adminSession.update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      });
    }
    const summary = await this.summary(session.adminId);
    return {
      id: summary.id,
      email: summary.email,
      displayName: summary.displayName,
      sessionId: session.id,
      roles: summary.roles,
      permissions: new Set(summary.permissions),
      mustChangePassword: summary.mustChangePassword,
      sponsorId: summary.sponsorId,
    };
  }

  async logout(sessionId: string, now = new Date()): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  async changePassword(
    adminId: string,
    current: string,
    next: string,
    sessionId: string,
  ): Promise<void> {
    const admin = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: adminId } });
    if (!(await verifyPassword(current, admin.passwordHash))) {
      throw new ForbiddenException({
        code: 'ADMIN_INVALID_CREDENTIALS',
        message: 'Current password is wrong',
      });
    }
    const problem = passwordProblem(next);
    if (problem || next === current) {
      throw new BadRequestException({
        code: 'PASSWORD_WEAK',
        message: 'Choose a stronger password',
        details: { reason: problem ?? 'same_as_current' },
      });
    }
    await this.prisma.adminUser.update({
      where: { id: adminId },
      data: { passwordHash: await hashPassword(next), mustChangePassword: false },
    });
    // Every other session is signed out when the password changes.
    await this.prisma.adminSession.updateMany({
      where: { adminId, id: { not: sessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
