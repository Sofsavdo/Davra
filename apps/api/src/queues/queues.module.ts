import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { type EnvVars } from '../config/env';
import {
  bullConnection,
  MAINTENANCE_QUEUE,
  NOTIFICATIONS_QUEUE,
  BROADCAST_QUEUE,
  GROUP_PLAY_QUEUE,
} from './queues';

export const NOTIFICATIONS = Symbol('NOTIFICATIONS_QUEUE');
export const MAINTENANCE = Symbol('MAINTENANCE_QUEUE');
export const BROADCAST = Symbol('BROADCAST_QUEUE');
export const GROUP_PLAY = Symbol('GROUP_PLAY_QUEUE');

const queueProvider = (token: symbol, name: string) => ({
  provide: token,
  inject: [ConfigService],
  useFactory: (config: ConfigService<EnvVars, true>) =>
    new Queue(name, {
      connection: bullConnection(config.get('REDIS_URL', { infer: true })),
      defaultJobOptions: { removeOnComplete: 1000, removeOnFail: 5000 },
    }),
});

/** Producers for BullMQ queues; consumers run in the worker process (src/worker.ts). */
@Global()
@Module({
  providers: [
    queueProvider(NOTIFICATIONS, NOTIFICATIONS_QUEUE),
    queueProvider(MAINTENANCE, MAINTENANCE_QUEUE),
    queueProvider(BROADCAST, BROADCAST_QUEUE),
    queueProvider(GROUP_PLAY, GROUP_PLAY_QUEUE),
  ],
  exports: [NOTIFICATIONS, MAINTENANCE, BROADCAST, GROUP_PLAY],
})
export class QueuesModule implements OnApplicationShutdown {
  constructor(
    @Inject(NOTIFICATIONS) private readonly notifications: Queue,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
    @Inject(BROADCAST) private readonly broadcast: Queue,
    @Inject(GROUP_PLAY) private readonly groupPlay: Queue,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([
      this.notifications.close(),
      this.maintenance.close(),
      this.broadcast.close(),
      this.groupPlay.close(),
    ]);
  }
}
