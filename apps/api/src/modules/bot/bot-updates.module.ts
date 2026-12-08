import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GateModule } from '../gate/gate.module';
import { BotSetupService } from './bot-setup.service';
import { BotUpdatesService } from './bot-updates.service';
import { BotModule } from './bot.module';
import { TelegramWebhookController } from './telegram-webhook.controller';

/** Update handling (API process only): webhook in production, polling in development. */
@Module({
  imports: [BotModule, AuthModule, GateModule],
  controllers: [TelegramWebhookController],
  providers: [BotUpdatesService, BotSetupService],
})
export class BotUpdatesModule {}
