import { Global, Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { AdminAnalyticsController } from './admin-analytics.controller';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsReportService } from './analytics-report.service';
import { AnalyticsService } from './analytics.service';

/** The emitter alone: safe for the worker process, which has no HTTP server or admin guard. */
@Global()
@Module({ providers: [AnalyticsService], exports: [AnalyticsService] })
export class AnalyticsCoreModule {}

/** HTTP side: the browser endpoint and the admin reports. */
@Module({
  imports: [AnalyticsCoreModule],
  controllers: [AnalyticsController, AdminAnalyticsController],
  providers: [AnalyticsReportService, AuthGuard, OptionalAuthGuard],
})
export class AnalyticsModule {}
