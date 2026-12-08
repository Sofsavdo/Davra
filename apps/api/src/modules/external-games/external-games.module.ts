import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { AdminExternalGamesController } from './admin-external-games.controller';
import { ExternalGame } from './external-games.game';
import { ExternalGamesController } from './external-games.controller';
import { ExternalGamesService } from './external-games.service';

@Module({
  imports: [GameEngineModule],
  controllers: [ExternalGamesController, AdminExternalGamesController],
  providers: [ExternalGame, ExternalGamesService, AuthGuard],
})
export class ExternalGamesModule {}
