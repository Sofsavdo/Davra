import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { AlertsModule } from '../alerts/alerts.module';
import { BotModule } from '../bot/bot.module';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { CampaignsModule } from '../sponsors/campaigns.module';
import { UsersModule } from '../users/users.module';
import { AdminTasksController } from './admin-tasks.controller';
import { TasksAdminService } from './tasks-admin.service';
import { TasksController } from './tasks.controller';
import { TasksRecheckService } from './tasks-recheck.service';
import { TasksService } from './tasks.service';

@Module({
  imports: [AlertsModule, BotModule, CampaignsModule, GameEngineModule, UsersModule],
  controllers: [TasksController, AdminTasksController],
  providers: [TasksService, TasksAdminService, TasksRecheckService, AuthGuard],
  exports: [TasksService, TasksRecheckService],
})
export class TasksModule {}
