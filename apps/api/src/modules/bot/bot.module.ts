import { Module } from '@nestjs/common';
import { BotService } from './bot.service';

/** The bot client only; update handling lives in BotUpdatesModule (API process). */
@Module({
  providers: [BotService],
  exports: [BotService],
})
export class BotModule {}
