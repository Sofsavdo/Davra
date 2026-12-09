import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { AdminInsightsController, PresenceController } from './insights.controller';
import { InsightsService } from './insights.service';
import { PresenceService } from './presence.service';

/** Admin insights (TZ 8.2, 11) and the app heartbeat they read. */
@Module({
  controllers: [PresenceController, AdminInsightsController],
  providers: [InsightsService, PresenceService, AuthGuard, OptionalAuthGuard],
})
export class InsightsModule {}
