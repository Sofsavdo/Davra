import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ANALYTICS_PLATFORMS, CLIENT_EVENTS } from '@davra/shared';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { OptionalAuthGuard, ViewerUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { AnalyticsService } from './analytics.service';

class ClientEventDto {
  @IsIn(CLIENT_EVENTS) name!: (typeof CLIENT_EVENTS)[number];
  @IsOptional() @IsIn(ANALYTICS_PLATFORMS) platform?: (typeof ANALYTICS_PLATFORMS)[number];
  @IsOptional() @IsString() @MaxLength(32) @Matches(/^[a-z0-9_-]+$/) src?: string;
}

/** The few events only a browser can see (TZ 11.3). Whitelisted; no free-form properties. */
@ApiTags('analytics')
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Post('events')
  @HttpCode(204)
  @UseGuards(OptionalAuthGuard, RateLimitGuard)
  @RateLimit({ name: 'analytics.client', limit: 600, windowSec: 60, by: 'ip' })
  report(@Body() dto: ClientEventDto, @ViewerUser() viewer?: AuthUser): void {
    this.analytics.emit(dto.name, {
      userId: viewer?.id ?? null,
      src: dto.src ?? null,
      platform: dto.platform === 'miniapp' ? 'miniapp' : 'web',
    });
  }
}
