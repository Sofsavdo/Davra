import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { BotModule } from '../bot/bot.module';
import { AdminTasksController } from './admin-tasks.controller';
import { TasksAdminService } from './tasks-admin.service';
import { TasksController } from './tasks.controller';
import { TasksModule } from './tasks.module';

/** HTTP surface for tasks (user and admin); API process only. */
@Module({
  imports: [TasksModule, BotModule],
  controllers: [TasksController, AdminTasksController],
  providers: [TasksAdminService, AuthGuard],
})
export class TasksHttpModule {}
