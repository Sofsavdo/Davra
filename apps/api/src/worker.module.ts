import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env';
import { ChannelPostsModule } from './modules/channel-posts/channel-posts.module';
import { AnalyticsCoreModule } from './modules/analytics/analytics.module';
import { MilestonesModule } from './modules/milestones/milestones.module';
import { GroupChallengesModule } from './modules/group-challenges/group-challenges.module';
import { GroupPlayModule } from './modules/group-play/group-play.module';
import { BizModule } from './modules/biz/biz.module';
import { RegionsModule } from './modules/regions/regions.module';
import { ProgressModule } from './modules/progress/progress.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { PrizeLifecycleModule } from './modules/prizes/prize-lifecycle.module';
import { SellzenConnectorModule } from './modules/prizes/sellzen-connector.module';
import { BroadcastEngineModule } from './modules/broadcast/broadcast-engine.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { LettersModule } from './modules/letters/letters.module';
import { CampaignsModule } from './modules/sponsors/campaigns.module';
import { ModerationModule } from './modules/moderation/moderation.module';
import { SettingsModule } from './modules/settings/settings.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueuesModule } from './queues/queues.module';
import { RedisModule } from './redis/redis.module';
import { WorkersService } from './workers.service';

/** Worker process: BullMQ consumers and scheduled jobs; no HTTP server, no bot update handling. */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    PrismaModule,
    RedisModule,
    QueuesModule,
    NotificationsModule,
    ProgressModule,
    RegionsModule,
    SettingsModule,
    ModerationModule,
    BizModule,
    LettersModule,
    TasksModule,
    BroadcastEngineModule,
    AlertsModule,
    PrizeLifecycleModule,
    SellzenConnectorModule,
    CampaignsModule,
    ChannelPostsModule,
    MilestonesModule,
    AnalyticsCoreModule,
    GroupChallengesModule,
    GroupPlayModule,
  ],
  providers: [WorkersService],
})
export class WorkerModule {}
