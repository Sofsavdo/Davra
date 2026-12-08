import { Module } from '@nestjs/common';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { SettingsModule } from '../settings/settings.module';
import { AdminBlitzController } from './admin-blitz.controller';
import { BlitzGame } from './blitz.game';

@Module({
  imports: [GameEngineModule, SettingsModule],
  controllers: [AdminBlitzController],
  providers: [BlitzGame],
})
export class BlitzModule {}
