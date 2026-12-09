import { ContentModule } from './modules/content/content.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { AdminModule } from './modules/admin/admin.module';
import { InsightsModule } from './modules/insights/insights.module';
import { AuthModule } from './modules/auth/auth.module';
import { BizModule } from './modules/biz/biz.module';
import { BotUpdatesModule } from './modules/bot/bot-updates.module';
import { GameEngineModule } from './modules/game-engine/game-engine.module';
import { PrizesModule } from './modules/prizes/prizes.module';
import { RecommendationsModule } from './modules/recommendations/recommendations.module';
import { FinanceModule } from './modules/finance/finance.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AdsModule } from './modules/ads/ads.module';
import { BroadcastsModule } from './modules/broadcast/broadcasts.module';
import { GateModule } from './modules/gate/gate.module';
import { TasksHttpModule } from './modules/tasks/tasks-http.module';
import { LettersModule } from './modules/letters/letters.module';
import { SponsorsModule } from './modules/sponsors/sponsors.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { ModerationModule } from './modules/moderation/moderation.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SettingsModule } from './modules/settings/settings.module';
import { BlitzModule } from './modules/blitz/blitz.module';
import { IqModule } from './modules/iq/iq.module';
import { MemoryModule } from './modules/memory/memory.module';
import { ExternalGamesModule } from './modules/external-games/external-games.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { MetricsModule } from './metrics/metrics.module';
import { PredictionsModule } from './modules/predictions/predictions.module';
import { WordTopModule } from './modules/word-top/word-top.module';
import { DailyModule } from './modules/daily/daily.module';
import { ChannelPostsModule } from './modules/channel-posts/channel-posts.module';
import { GroupChallengesModule } from './modules/group-challenges/group-challenges.module';
import { MilestonesModule } from './modules/milestones/milestones.module';
import { RoomsModule } from './modules/rooms/rooms.module';
import { SeasonsModule } from './modules/seasons/seasons.module';
import { CardsModule } from './modules/cards/cards.module';
import { RegionsModule } from './modules/regions/regions.module';
import { ProgressModule } from './modules/progress/progress.module';
import { DuelsModule } from './modules/duels/duels.module';
import { ShareModule } from './modules/share/share.module';
import { StatsModule } from './modules/stats/stats.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';
import { QueuesModule } from './queues/queues.module';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    PrismaModule,
    ContentModule,
    RedisModule,
    QueuesModule,
    HealthModule,
    UsersModule,
    AuthModule,
    AdminModule,
    ShareModule,
    StatsModule,
    BlitzModule,
    WordTopModule,
    MemoryModule,
    IqModule,
    PredictionsModule,
    MetricsModule,
    AnalyticsModule,
    InsightsModule,
    ExternalGamesModule,
    DuelsModule,
    DailyModule,
    ProgressModule,
    RegionsModule,
    CardsModule,
    SeasonsModule,
    ChannelPostsModule,
    MilestonesModule,
    GroupChallengesModule,
    RoomsModule,
    SettingsModule,
    ModerationModule,
    BizModule,
    LettersModule,
    GateModule,
    TasksHttpModule,
    BroadcastsModule,
    AdsModule,
    FinanceModule,
    ReportsModule,
    PrizesModule,
    RecommendationsModule,
    GameEngineModule,
    SponsorsModule,
    UploadsModule,
    NotificationsModule,
    BotUpdatesModule,
  ],
})
export class AppModule {}
