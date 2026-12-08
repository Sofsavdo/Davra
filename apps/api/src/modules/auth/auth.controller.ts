import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser, clientIp, readCookie, userAgent } from '../../common/request';
import { type EnvVars } from '../../config/env';
import { RecoveryCodeDto } from '../users/users.dto';
import {
  AuthResponseDto,
  GuestAuthDto,
  LinkStartResponseDto,
  RecoverDto,
  RefreshDto,
  TelegramAuthDto,
  TelegramLinkDto,
} from './auth.dto';
import { AuthService } from './auth.service';
import { type ClientContext } from './session.service';

export const GUEST_COOKIE = 'davra_gt';
export const REFRESH_COOKIE = 'davra_rt';
const COOKIE_PATH = '/api/v1/auth';
const GUEST_COOKIE_MAX_AGE_MS = 400 * 86_400_000; // browsers cap cookie lifetime at 400 days

@ApiTags('auth')
@UseGuards(RateLimitGuard)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  @Post('guest')
  @HttpCode(200)
  // Q35: carriers put thousands of people behind one IP (CGNAT), so the IP limit only stops a
  // single host flooding sign-ups; the tight limit is per device.
  @RateLimit(
    { name: 'auth.guest', limit: 3000, windowSec: 3600, by: 'ip' },
    { name: 'auth.guest-device', limit: 60, windowSec: 3600, by: 'device' },
  )
  @ApiOkResponse({ type: AuthResponseDto, description: 'Resumed or created guest profile' })
  async guest(
    @Body() dto: GuestAuthDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.guest(
      dto,
      this.client(req, dto.deviceId),
      readCookie(req, GUEST_COOKIE),
    );
    this.setCookies(res, result);
    return result;
  }

  @Post('telegram')
  @HttpCode(200)
  // initData is HMAC-checked; the limit only guards CPU, and must survive CGNAT (Q35).
  @RateLimit({ name: 'auth.telegram', limit: 1200, windowSec: 600, by: 'ip' })
  @ApiOkResponse({ type: AuthResponseDto, description: 'Signed in with Mini App initData' })
  async telegram(
    @Body() dto: TelegramAuthDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.telegram(
      dto,
      this.client(req, dto.deviceId),
      readCookie(req, GUEST_COOKIE),
    );
    this.setCookies(res, result);
    return result;
  }

  @Post('telegram-link/start')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @RateLimit({ name: 'auth.link-start', limit: 10, windowSec: 3600, by: 'user' })
  @ApiCreatedResponse({ type: LinkStartResponseDto })
  startLink(@CurrentUser() user: AuthUser): Promise<LinkStartResponseDto> {
    return this.auth.startLink(user.id);
  }

  @Post('telegram-link')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @RateLimit({ name: 'auth.link', limit: 60, windowSec: 600, by: 'user' })
  @ApiOkResponse({
    type: AuthResponseDto,
    description: 'Telegram linked; may sign into the merged profile',
  })
  async link(
    @CurrentUser() user: AuthUser,
    @Body() dto: TelegramLinkDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.link(user.id, dto, this.client(req, dto.deviceId));
    this.setCookies(res, result);
    return result;
  }

  @Post('recover')
  @HttpCode(200)
  @RateLimit(
    { name: 'auth.recover', limit: 5, windowSec: 900, by: 'ip' },
    { name: 'auth.recover-day', limit: 20, windowSec: 86_400, by: 'ip' },
  )
  @ApiOkResponse({
    type: AuthResponseDto,
    description: 'Guest profile restored; code and token rotated',
  })
  async recover(
    @Body() dto: RecoverDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const result = await this.auth.recover(dto.code, this.client(req, dto.deviceId));
    this.setCookies(res, result);
    return result;
  }

  @Post('recovery-code')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @RateLimit({ name: 'auth.recovery-code', limit: 5, windowSec: 3600, by: 'user' })
  @ApiCreatedResponse({ type: RecoveryCodeDto })
  async regenerateRecoveryCode(@CurrentUser() user: AuthUser): Promise<RecoveryCodeDto> {
    return { recoveryCode: await this.auth.regenerateRecoveryCode(user.id) };
  }

  @Post('refresh')
  @HttpCode(200)
  @RateLimit({ name: 'auth.refresh', limit: 2400, windowSec: 600, by: 'ip' })
  @ApiOkResponse({ type: AuthResponseDto })
  async refresh(
    @Body() dto: RefreshDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponseDto> {
    const token = dto.refreshToken ?? readCookie(req, REFRESH_COOKIE);
    if (!token)
      throw new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Sign in again' });
    const result = await this.auth.refresh(token, dto.deviceId);
    this.setCookies(res, result);
    return result;
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiNoContentResponse({
    description: 'Current session revoked; the guest profile stays on this device',
  })
  async logout(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(user.sessionId);
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
  }

  private client(req: Request, deviceId: string): ClientContext {
    return { clientDeviceId: deviceId, ip: clientIp(req), userAgent: userAgent(req) };
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get('COOKIE_SECURE', { infer: true }),
      domain: this.config.get('COOKIE_DOMAIN', { infer: true }),
      path: COOKIE_PATH,
    };
  }

  private setCookies(res: Response, result: AuthResponseDto): void {
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...this.cookieOptions(),
      maxAge: this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * 86_400_000,
    });
    if (result.guestToken) {
      res.cookie(GUEST_COOKIE, result.guestToken, {
        ...this.cookieOptions(),
        maxAge: GUEST_COOKIE_MAX_AGE_MS,
      });
    }
  }
}
