import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { UsersModule } from '../users/users.module';
import { SettingsModule } from '../settings/settings.module';
import { GameEngineService } from './game-engine.service';
import { GameRegistry } from './game-registry';
import { GameStatusController, GamesController } from './games.controller';
import { XpService } from './xp.service';

/** Shared engine for every game (TZ 4.8). Game modules import this and register a definition. */
@Module({
  imports: [SettingsModule, UsersModule],
  controllers: [GamesController, GameStatusController],
  providers: [GameRegistry, GameEngineService, XpService, AuthGuard],
  exports: [GameRegistry, GameEngineService, XpService],
})
export class GameEngineModule {}
