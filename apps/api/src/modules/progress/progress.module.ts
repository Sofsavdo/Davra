import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { LeaguesService } from '../leagues/leagues.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { StreaksService } from '../streaks/streaks.service';
import { UsersModule } from '../users/users.module';
import { ProgressController } from './progress.controller';

/** Streaks and weekly leagues, fed by finished game plays (TZ 2.3). */
@Module({
  imports: [GameEngineModule, NotificationsModule, UsersModule],
  controllers: [ProgressController],
  providers: [StreaksService, LeaguesService, AuthGuard],
  exports: [StreaksService, LeaguesService],
})
export class ProgressModule {}
