import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { DailyController } from './daily.controller';
import { DailyService } from './daily.service';

@Module({
  imports: [GameEngineModule],
  controllers: [DailyController],
  providers: [DailyService, AuthGuard],
})
export class DailyModule {}
