import {
  Body,
  Controller,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Update } from 'grammy/types';
import { safeEqual } from '../../common/crypto';
import { type EnvVars } from '../../config/env';
import { BotService } from './bot.service';

/**
 * Telegram webhook (TZ 3.3). Telegram sends the secret configured with `setWebhook` in
 * `X-Telegram-Bot-Api-Secret-Token`; anything else is rejected before the update is parsed.
 */
@ApiExcludeController()
@Controller('webhooks/telegram')
export class TelegramWebhookController {
  constructor(
    private readonly bots: BotService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Headers('x-telegram-bot-api-secret-token') secret: string | undefined,
    @Body() update: Update,
  ): Promise<{ ok: true }> {
    const expected = this.config.get('TELEGRAM_WEBHOOK_SECRET', { infer: true });
    if (this.config.get('TELEGRAM_BOT_MODE', { infer: true }) !== 'webhook' || !expected) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found' });
    }
    if (!secret || !safeEqual(secret, expected)) {
      throw new UnauthorizedException({ code: 'WEBHOOK_FORBIDDEN', message: 'Invalid secret' });
    }
    await this.bots.bot.handleUpdate(update);
    return { ok: true };
  }
}
