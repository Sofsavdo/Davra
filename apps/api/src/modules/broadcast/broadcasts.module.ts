import { Module } from '@nestjs/common';
import { ModerationModule } from '../moderation/moderation.module';
import { SettingsModule } from '../settings/settings.module';
import { BroadcastEngineModule } from './broadcast-engine.module';
import { BroadcastRedirectController } from './broadcast-redirect.controller';
import { BroadcastsController } from './broadcasts.controller';

@Module({
  imports: [BroadcastEngineModule, ModerationModule, SettingsModule],
  controllers: [BroadcastsController, BroadcastRedirectController],
})
export class BroadcastsModule {}
