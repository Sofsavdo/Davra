import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type Request, type Response } from 'express';
import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { clientIp, userAgent } from '../../common/request';
import { type EnvVars } from '../../config/env';
import { ADMIN_COOKIE } from './admin.constants';
import {
  AdminAuthService,
  type AdminSummary,
  type LoginStep,
  type SessionInfo,
} from './admin-auth.service';
import { AdminGuard, AllowPasswordChange, CurrentAdmin } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';

class LoginDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(200) password!: string;
}

class VerifyDto {
  @IsString() @MinLength(10) @MaxLength(100) challenge!: string;
  @Matches(/^\d{6}$/) code!: string;
}

class ChangePasswordDto {
  @IsString() @MaxLength(200) current!: string;
  @IsString() @MinLength(1) @MaxLength(200) next!: string;
}

@ApiTags('admin-auth')
@Controller('admin/auth')
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'admin.login', limit: 20, windowSec: 900, by: 'ip' })
  @ApiOkResponse({ description: 'Step 1: password. Returns the 2FA step (`totp` or `enroll`).' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Omit<LoginStep, 'session'> & { admin?: AdminSummary }> {
    const { session, ...step } = await this.auth.login(dto.email, dto.password, {
      ip: clientIp(req),
      userAgent: userAgent(req),
    });
    if (!session) return step;
    this.setCookie(res, session);
    return { ...step, admin: session.admin };
  }

  private setCookie(res: Response, session: SessionInfo): void {
    res.cookie(ADMIN_COOKIE, session.token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      // Shared by /admin and /cabinet (sponsor staff use the same login); mutations still need the CSRF header.
      path: '/api/v1',
      expires: session.expiresAt,
    });
  }

  @Post('verify')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'admin.verify', limit: 30, windowSec: 900, by: 'ip' })
  @ApiOkResponse({ description: 'Step 2: the 2FA code. Sets the httpOnly session cookie.' })
  async verify(
    @Body() dto: VerifyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ admin: AdminSummary }> {
    const session = await this.auth.verifyChallenge(dto.challenge, dto.code, {
      ip: clientIp(req),
      userAgent: userAgent(req),
    });
    this.setCookie(res, session);
    return { admin: session.admin };
  }

  @Get('me')
  @UseGuards(AdminGuard)
  @AllowPasswordChange()
  me(
    @CurrentAdmin() admin: AdminPrincipal,
  ): Omit<AdminSummary, 'permissions'> & { permissions: string[]; twoFactor: boolean } {
    return {
      id: admin.id,
      email: admin.email,
      displayName: admin.displayName,
      roles: admin.roles,
      permissions: [...admin.permissions].sort(),
      mustChangePassword: admin.mustChangePassword,
      sponsorId: admin.sponsorId,
      /** False when ADMIN_REQUIRE_2FA is off: the panel then hides the 2FA code box. */
      twoFactor: this.config.get('ADMIN_REQUIRE_2FA', { infer: true }),
    };
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  @AllowPasswordChange()
  async logout(
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(admin.sessionId);
    await this.audit.record(req, {
      action: 'admin.logout',
      targetType: 'admin',
      targetId: admin.id,
    });
    res.clearCookie(ADMIN_COOKIE, { path: '/api/v1' });
    res.clearCookie(ADMIN_COOKIE, { path: '/api/v1/admin' }); // sessions started before the path change
  }

  @Post('change-password')
  @HttpCode(204)
  @UseGuards(AdminGuard, RateLimitGuard)
  @RateLimit({ name: 'admin.password', limit: 10, windowSec: 900, by: 'ip' })
  @AllowPasswordChange()
  async changePassword(
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
    @Body() dto: ChangePasswordDto,
  ): Promise<void> {
    await this.auth.changePassword(admin.id, dto.current, dto.next, admin.sessionId);
    await this.audit.record(req, {
      action: 'admin.password_changed',
      targetType: 'admin',
      targetId: admin.id,
    });
  }
}
