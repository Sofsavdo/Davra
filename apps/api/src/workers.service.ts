import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { reportError } from './common/monitoring';
import { ConfigService } from '@nestjs/config';
import { DelayedError, type Job, type Queue, Worker } from 'bullmq';
import { type EnvVars } from './config/env';
import { QuestionQualityService } from './modules/biz/question-quality.service';
import { LettersDailyService } from './modules/letters/letters-daily.service';
import { BroadcastEngineService } from './modules/broadcast/broadcast-engine.service';
import { LeaguesService } from './modules/leagues/leagues.service';
import { ChannelPostsService } from './modules/channel-posts/channel-posts.service';
import { AnalyticsService } from './modules/analytics/analytics.service';
import { MilestonesService } from './modules/milestones/milestones.service';
import { GroupChallengesService } from './modules/group-challenges/group-challenges.service';
import { GROUP_DAILY_JOB, GroupDailyService } from './modules/group-play/group-daily.service';
import { GroupQuizService, QUIZ_CLOSE_JOB } from './modules/group-play/group-quiz.service';
import { GROUP_REWARDS_JOB, GroupRewardsService } from './modules/group-play/group-rewards.service';
import { RegionsService } from './modules/regions/regions.service';
import { StreaksService } from './modules/streaks/streaks.service';
import { PrizeLifecycleService } from './modules/prizes/prize-lifecycle.service';
import { AlertsService } from './modules/alerts/alerts.service';
import { SellzenConnectorService } from './modules/prizes/sellzen-connector.service';
import { TasksRecheckService } from './modules/tasks/tasks-recheck.service';
import { CampaignsService } from './modules/sponsors/campaigns.service';
import {
  NotificationProcessor,
  type Outcome,
} from './modules/notifications/notification.processor';
import { BROADCAST, GROUP_PLAY, MAINTENANCE } from './queues/queues.module';
import {
  BROADCAST_QUEUE,
  bullConnection,
  GROUP_PLAY_QUEUE,
  MAINTENANCE_QUEUE,
  NOTIFICATIONS_QUEUE,
} from './queues/queues';

/** Nightly question quality run at 03:10 Tashkent time (TZ 4.1). */
const QUALITY_CRON = '10 3 * * *';
/** Daily "a new word is open" reminder at 10:00 Tashkent time (TZ 4.2). */
const LETTERS_DAILY_CRON = '0 10 * * *';
const GROUP_CHALLENGES_CRON = '* * * * *';
const MILESTONES_CRON = '*/10 * * * *';
const CHANNEL_POSTS_CRON = '* * * * *';
const CAMPAIGN_LIFECYCLE_CRON = '*/5 * * * *';
/** Evening nudge for runs that are still alive today (TZ 2.3). */
const STREAK_REMINDER_CRON = '0 19 * * *';
/** Finished league weeks are closed shortly after Monday 00:00 Tashkent; hourly is a cheap safety net. */
const LEAGUE_CLOSE_CRON = '10 * * * *';
const GATE_RECHECK_CRON = '*/15 * * * *';
/** Unclaimed prizes return to stock, old ones expire, reminders go out (TZ 6.3, 6.7). */
const PRIZE_LIFECYCLE_CRON = '*/10 * * * *';
/** Daily button post in groups (Q120): early evening, when group chats are most active. */
const GROUP_DAILY_CRON = '0 18 * * *';
/** Group-add prizes (Q121): hourly check of groups the bot joined in the last week. */
const GROUP_REWARDS_CRON = '25 * * * *';

/**
 * BullMQ consumers (TZ 9.2). The notification worker is limited to TELEGRAM_SEND_RATE_PER_SEC
 * (25/s by default) across all worker processes, because BullMQ keeps the limiter in Redis.
 */
@Injectable()
export class WorkersService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(WorkersService.name);
  private readonly workers: Worker[] = [];

  constructor(
    private readonly config: ConfigService<EnvVars, true>,
    private readonly notifications: NotificationProcessor,
    private readonly quality: QuestionQualityService,
    private readonly lettersDaily: LettersDailyService,
    private readonly campaigns: CampaignsService,
    private readonly tasksRecheck: TasksRecheckService,
    private readonly broadcasts: BroadcastEngineService,
    private readonly prizeLifecycle: PrizeLifecycleService,
    private readonly sellzen: SellzenConnectorService,
    private readonly alerts: AlertsService,
    private readonly streaks: StreaksService,
    private readonly leagues: LeaguesService,
    private readonly regions: RegionsService,
    private readonly channelPosts: ChannelPostsService,
    private readonly milestones: MilestonesService,
    private readonly analytics: AnalyticsService,
    private readonly groupChallenges: GroupChallengesService,
    private readonly groupQuiz: GroupQuizService,
    private readonly groupDaily: GroupDailyService,
    private readonly groupRewards: GroupRewardsService,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
    @Inject(BROADCAST) private readonly broadcastQueue: Queue,
    @Inject(GROUP_PLAY) private readonly groupPlayQueue: Queue,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const url = this.config.get('REDIS_URL', { infer: true });
    const rate = this.config.get('TELEGRAM_SEND_RATE_PER_SEC', { infer: true });

    const notifications: Worker = new Worker(
      NOTIFICATIONS_QUEUE,
      async (job: Job, token?: string) => {
        const outcome = await this.runNotification(job);
        if (outcome.status !== 'retry') return outcome;
        if (outcome.global) {
          await notifications.rateLimit(outcome.delayMs);
          throw Worker.RateLimitError();
        }
        await job.moveToDelayed(Date.now() + outcome.delayMs, token);
        throw new DelayedError();
      },
      { connection: bullConnection(url), concurrency: 10, limiter: { max: rate, duration: 1000 } },
    );

    const maintenance = new Worker(
      MAINTENANCE_QUEUE,
      async (job: Job) => {
        if (job.name === 'question-quality') return this.quality.run();
        if (job.name === 'letters-daily') return this.lettersDaily.run();
        if (job.name === 'campaign-lifecycle') return this.campaigns.tick();
        if (job.name === 'gate-recheck') return this.tasksRecheck.run();
        if (job.name === 'prize-lifecycle') {
          const result = await this.prizeLifecycle.tick();
          await this.sellzen.autoReplenish();
          await this.sellzen.reconcile();
          await this.alerts.scan();
          return result;
        }
        if (job.name === 'group-challenges') return this.groupChallenges.refresh();
        if (job.name === 'milestones') return this.milestones.check();
        if (job.name === 'analytics-partitions') return this.analytics.ensurePartitions();
        if (job.name === 'channel-posts') return this.channelPosts.refresh();
        if (job.name === 'streak-reminder') return this.streaks.remindBurning();
        if (job.name === 'league-close') {
          await this.regions.closeFinishedSeasons();
          return this.leagues.closeFinishedWeeks();
        }
        this.logger.warn(`unknown maintenance job ${job.name}`);
        return null;
      },
      { connection: bullConnection(url), concurrency: 1 },
    );
    await this.maintenance.upsertJobScheduler(
      'question-quality',
      { pattern: QUALITY_CRON, tz: 'Asia/Tashkent' },
      { name: 'question-quality' },
    );

    await this.maintenance.upsertJobScheduler(
      'letters-daily',
      { pattern: LETTERS_DAILY_CRON, tz: 'Asia/Tashkent' },
      { name: 'letters-daily' },
    );

    await this.maintenance.upsertJobScheduler(
      'campaign-lifecycle',
      { pattern: CAMPAIGN_LIFECYCLE_CRON, tz: 'Asia/Tashkent' },
      { name: 'campaign-lifecycle' },
    );

    await this.maintenance.upsertJobScheduler(
      'prize-lifecycle',
      { pattern: PRIZE_LIFECYCLE_CRON, tz: 'Asia/Tashkent' },
      { name: 'prize-lifecycle' },
    );

    await this.maintenance.upsertJobScheduler(
      'streak-reminder',
      { pattern: STREAK_REMINDER_CRON, tz: 'Asia/Tashkent' },
      { name: 'streak-reminder' },
    );

    await this.maintenance.upsertJobScheduler(
      'league-close',
      { pattern: LEAGUE_CLOSE_CRON, tz: 'Asia/Tashkent' },
      { name: 'league-close' },
    );

    await this.maintenance.upsertJobScheduler(
      'group-challenges',
      { pattern: GROUP_CHALLENGES_CRON, tz: 'Asia/Tashkent' },
      { name: 'group-challenges' },
    );

    await this.maintenance.upsertJobScheduler(
      'analytics-partitions',
      { pattern: '30 3 * * *', tz: 'Asia/Tashkent' },
      { name: 'analytics-partitions' },
    );

    await this.maintenance.upsertJobScheduler(
      'milestones',
      { pattern: MILESTONES_CRON, tz: 'Asia/Tashkent' },
      { name: 'milestones' },
    );

    await this.maintenance.upsertJobScheduler(
      'channel-posts',
      { pattern: CHANNEL_POSTS_CRON, tz: 'Asia/Tashkent' },
      { name: 'channel-posts' },
    );

    await this.maintenance.upsertJobScheduler(
      'gate-recheck',
      { pattern: GATE_RECHECK_CRON, tz: 'Asia/Tashkent' },
      { name: 'gate-recheck' },
    );

    // One tick a second; concurrency 1 keeps ticks from overlapping, so the speed stays within the limit.
    const broadcast = new Worker(BROADCAST_QUEUE, () => this.broadcasts.pump(), {
      connection: bullConnection(url),
      concurrency: 1,
    });
    await this.broadcastQueue.upsertJobScheduler(
      'broadcast-pump',
      { every: 1000 },
      { name: 'broadcast-pump' },
    );

    // Question timers must not wait behind the long daily run, so several jobs run side by side.
    const groupPlay = new Worker(
      GROUP_PLAY_QUEUE,
      async (job: Job) => {
        if (job.name === QUIZ_CLOSE_JOB) {
          const data = job.data as { rid?: string; n?: number };
          if (typeof data.rid === 'string' && typeof data.n === 'number') {
            await this.groupQuiz.close(data.rid, data.n);
          }
          return null;
        }
        if (job.name === GROUP_DAILY_JOB) return this.groupDaily.run();
        if (job.name === GROUP_REWARDS_JOB) return this.groupRewards.run();
        this.logger.warn(`unknown group-play job ${job.name}`);
        return null;
      },
      { connection: bullConnection(url), concurrency: 8 },
    );
    await this.groupPlayQueue.upsertJobScheduler(
      GROUP_DAILY_JOB,
      { pattern: GROUP_DAILY_CRON, tz: 'Asia/Tashkent' },
      { name: GROUP_DAILY_JOB },
    );
    await this.groupPlayQueue.upsertJobScheduler(
      GROUP_REWARDS_JOB,
      { pattern: GROUP_REWARDS_CRON, tz: 'Asia/Tashkent' },
      { name: GROUP_REWARDS_JOB },
    );

    for (const worker of [notifications, maintenance, broadcast, groupPlay]) {
      worker.on('failed', (job, error) => {
        this.logger.warn(`${worker.name} job ${job?.id} failed: ${error.message}`);
        reportError(error);
      });
      this.workers.push(worker);
    }
    this.logger.log(`workers started (send rate ${rate}/s)`);
  }

  private runNotification(job: Job): Promise<Outcome> {
    const data = job.data as { id?: string; userId?: string; kind?: string; day?: string };
    if (job.name === 'send' && data.id) return this.notifications.processSend(data.id);
    if (job.name === 'digest' && data.userId && data.kind && data.day) {
      return this.notifications.processDigest(data.userId, data.kind, data.day);
    }
    return Promise.resolve({ status: 'failed', reason: 'bad_job' });
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.close()));
  }
}
