import { Module } from '@nestjs/common';
import { BotModule } from '../bot/bot.module';
import { SettingsModule } from '../settings/settings.module';
import { BroadcastEngineService } from './broadcast-engine.service';

/** Audience building and sending; shared by the API (opt-out, clicks) and the worker (the pump). */
@Module({
  imports: [BotModule, SettingsModule],
  providers: [BroadcastEngineService],
  exports: [BroadcastEngineService],
})
export class BroadcastEngineModule {}
