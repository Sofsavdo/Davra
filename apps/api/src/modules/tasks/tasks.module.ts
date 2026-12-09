import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { BotModule } from '../bot/bot.module';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { CampaignsModule } from '../sponsors/campaigns.module';
import { UsersModule } from '../users/users.module';
import { TasksRecheckService } from './tasks-recheck.service';
import { TasksService } from './tasks.service';

/** Core task logic with no controllers, so the worker process can import it without the admin stack. */
@Module({
  imports: [AlertsModule, BotModule, CampaignsModule, GameEngineModule, UsersModule],
  providers: [TasksService, TasksRecheckService],
  exports: [TasksService, TasksRecheckService],
})
export class TasksModule {}
