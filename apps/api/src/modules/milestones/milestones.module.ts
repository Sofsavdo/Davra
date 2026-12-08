import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { UsersModule } from '../users/users.module';
import { MilestonesController } from './milestones.controller';
import { MilestonesService } from './milestones.service';

@Module({
  imports: [NotificationsModule, SettingsModule, UsersModule],
  controllers: [MilestonesController],
  providers: [MilestonesService, AuthGuard],
  exports: [MilestonesService],
})
export class MilestonesModule {}
