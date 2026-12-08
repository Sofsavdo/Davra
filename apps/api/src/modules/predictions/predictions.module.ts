import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { AdminPredictionsController } from './admin-predictions.controller';
import { PredictionsController } from './predictions.controller';
import { PredictionsService } from './predictions.service';

@Module({
  imports: [GameEngineModule, SettingsModule, UsersModule],
  controllers: [PredictionsController, AdminPredictionsController],
  providers: [PredictionsService, AuthGuard, OptionalAuthGuard],
})
export class PredictionsModule {}
