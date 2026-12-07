import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env';
import { BizModule } from './modules/biz/biz.module';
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
    BizModule,
  ],
  providers: [WorkersService],
})
export class WorkerModule {}
