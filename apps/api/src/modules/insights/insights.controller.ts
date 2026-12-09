import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { OptionalAuthGuard, ViewerUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { AdminGuard, CurrentAdmin, Permissions } from '../admin/admin.guard';
import { type AdminPrincipal } from '../admin/admin.types';
import { InsightsRangeDto, PresenceBeatDto } from './insights.dto';
import { InsightsService } from './insights.service';
import { PresenceService } from './presence.service';

/** Heartbeat from the app (web or Mini App) for the admin live view. Signed-out visitors are not counted. */
@ApiTags('analytics')
@Controller('presence')
export class PresenceController {
  constructor(private readonly presence: PresenceService) {}

  @Post()
  @HttpCode(204)
  @UseGuards(OptionalAuthGuard, RateLimitGuard)
  @RateLimit({ name: 'presence.beat', limit: 30, windowSec: 60, by: 'user' })
  async beat(@Body() dto: PresenceBeatDto, @ViewerUser() viewer?: AuthUser): Promise<void> {
    if (!viewer) return;
    await this.presence.beat(viewer.id, dto.place, dto.platform).catch(() => undefined);
  }
}

/** Admin insights: live presence, top inviters, share funnel, traffic sources, prize codes. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/insights')
export class AdminInsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get('live')
  @Permissions('dashboard.read')
  @ApiOkResponse({
    description: 'Online now, by place/platform/duration; names only with users.read',
  })
  live(@CurrentAdmin() admin: AdminPrincipal) {
    return this.insights.live(admin.permissions.has('users.read'));
  }

  @Get('referrers')
  @Permissions('users.read')
  @ApiOkResponse({ description: 'People who brought the most new users in the period' })
  referrers(@Query() q: InsightsRangeDto) {
    return this.insights.referrers(q.days ?? 30);
  }

  @Get('funnel')
  @Permissions('analytics.read')
  @ApiOkResponse({ description: 'Share loop: share → open → answer → signup → returned → creator' })
  funnel(@Query() q: InsightsRangeDto) {
    return this.insights.funnel(q.days ?? 7);
  }

  @Get('sources')
  @Permissions('analytics.read')
  @ApiOkResponse({ description: 'Where new users come from, by signup source, platform and day' })
  sources(@Query() q: InsightsRangeDto) {
    return this.insights.sources(q.days ?? 30);
  }

  @Get('vouchers')
  @Permissions('prizes.read')
  @ApiOkResponse({
    description: 'Promo code stock and flow per prize, Sellzen orders and recent events',
  })
  vouchers(@Query() q: InsightsRangeDto) {
    return this.insights.vouchers(q.days ?? 30);
  }
}
