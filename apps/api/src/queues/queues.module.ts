import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { type EnvVars } from '../config/env';
import { bullConnection, MAINTENANCE_QUEUE, NOTIFICATIONS_QUEUE } from './queues';

export const NOTIFICATIONS = Symbol('NOTIFICATIONS_QUEUE');
export const MAINTENANCE = Symbol('MAINTENANCE_QUEUE');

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
  ],
  exports: [NOTIFICATIONS, MAINTENANCE],
})
export class QueuesModule implements OnApplicationShutdown {
  constructor(
    @Inject(NOTIFICATIONS) private readonly notifications: Queue,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([this.notifications.close(), this.maintenance.close()]);
  }
}
