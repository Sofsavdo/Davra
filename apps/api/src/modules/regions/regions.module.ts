import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { SettingsModule } from '../settings/settings.module';
import { RegionsController } from './regions.controller';
import { RegionsService } from './regions.service';

@Module({
  imports: [GameEngineModule, SettingsModule],
  controllers: [RegionsController],
  providers: [RegionsService, AuthGuard, OptionalAuthGuard],
  exports: [RegionsService],
})
export class RegionsModule {}
