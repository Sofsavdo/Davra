import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { DuelsController } from './duels.controller';
import { DuelsService } from './duels.service';

@Module({
  imports: [GameEngineModule, NotificationsModule, SettingsModule],
  controllers: [DuelsController],
  providers: [DuelsService, AuthGuard, OptionalAuthGuard],
})
export class DuelsModule {}
