import { Body, Controller, Get, Header, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { OptionalAuthGuard, ViewerUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { ShareEventsService } from './share-events.service';
import { BotService } from '../bot/bot.service';
import { ShareConfigDto, ShareEventDto } from './share.dto';

@ApiTags('share')
@UseGuards(OptionalAuthGuard, RateLimitGuard)
@Controller('share-events')
export class ShareController {
  constructor(private readonly events: ShareEventsService) {}

  @Post()
  @HttpCode(204)
  @RateLimit({ name: 'share.event', limit: 1200, windowSec: 3600, by: 'ip' })
  @ApiNoContentResponse({ description: 'Recorded (best effort)' })
  async record(@Body() dto: ShareEventDto, @ViewerUser() viewer?: AuthUser): Promise<void> {
    await this.events.record({
      objectType: dto.objectType,
      objectId: dto.objectId,
      event: dto.event,
      src: dto.src,
      userId: viewer?.id,
      refUserId: await this.events.userIdByPublicId(dto.ref),
    });
  }
}

/** Public, cacheable: which bot address share links use (TZ 3.2). */
@ApiTags('share')
@Controller('share')
export class ShareConfigController {
  constructor(private readonly bots: BotService) {}

  @Get('config')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOkResponse({ type: ShareConfigDto })
  config(): ShareConfigDto {
    return { bot: this.bots.links.botUsername, mainApp: this.bots.links.mainApp };
  }
}
