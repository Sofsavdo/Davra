import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { ShareEventsService } from './share-events.service';
import { BotService } from '../bot/bot.service';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import {
  PreparedShareDto,
  PreparedShareResultDto,
  ShareConfigDto,
  ShareEventDto,
} from './share.dto';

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
  constructor(
    private readonly bots: BotService,
    private readonly prisma: PrismaService,
    private readonly env: ConfigService<EnvVars, true>,
  ) {}

  @Get('config')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOkResponse({ type: ShareConfigDto })
  config(): ShareConfigDto {
    return { bot: this.bots.links.botUsername, mainApp: this.bots.links.mainApp };
  }

  /**
   * Mini App "send the card": a picture with the invitation and the link under it, sent to a chat
   * the person picks (`Telegram.WebApp.shareMessage`). Needs a verified Telegram account.
   */
  @Post('prepared')
  @HttpCode(200)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'share.prepared', limit: 60, windowSec: 3600, by: 'user' })
  @ApiOkResponse({ type: PreparedShareResultDto })
  async prepared(
    @CurrentUser() user: AuthUser,
    @Body() dto: PreparedShareDto,
  ): Promise<PreparedShareResultDto> {
    const bot = this.bots.links.botUsername;
    if (!dto.url.startsWith(`https://t.me/${bot}`)) {
      throw new UnprocessableEntityException({ code: 'BAD_SHARE_URL', message: 'Bad link' });
    }
    const identity = await this.prisma.telegramIdentity.findUnique({
      where: { userId: user.id },
    });
    if (!identity) {
      throw new UnprocessableEntityException({
        code: 'TELEGRAM_REQUIRED',
        message: 'Open Davra in Telegram',
      });
    }
    const base = this.env.get('WEB_BASE_URL', { infer: true });
    const photo = `${base}/card/quiz/${dto.quizId}/preview`;
    const saved = await this.bots.bot.api.savePreparedInlineMessage(
      Number(identity.telegramId),
      {
        type: 'photo',
        id: dto.quizId,
        photo_url: photo,
        thumbnail_url: photo,
        caption: `${dto.text}\n\n${dto.url}`.slice(0, 1024),
        reply_markup: { inline_keyboard: [[{ text: dto.button, url: dto.url }]] },
      },
      { allow_user_chats: true, allow_group_chats: true, allow_channel_chats: true },
    );
    return { id: saved.id };
  }
}
