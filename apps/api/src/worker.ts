import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { initMonitoring, reportError } from './common/monitoring';
import { WorkerModule } from './worker.module';

/** Separate entrypoint for queue consumers: `node dist/worker.js`. */
async function bootstrap(): Promise<void> {
  initMonitoring({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? 'development',
    release: process.env.SENTRY_RELEASE,
    service: 'worker',
  });
  process.on('unhandledRejection', (e) => reportError(e));
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  Logger.log('Worker started', 'Bootstrap');
}

void bootstrap();
