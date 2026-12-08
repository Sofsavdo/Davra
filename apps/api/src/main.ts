import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { type EnvVars } from './config/env';
import { RedisIoAdapter } from './modules/rooms/redis-io.adapter';
import { initMonitoring } from './common/monitoring';
import { BotService } from './modules/bot/bot.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.useWebSocketAdapter(new RedisIoAdapter(app));
  app.enableShutdownHooks();
  const config = app.get<ConfigService<EnvVars, true>>(ConfigService);
  initMonitoring({
    dsn: config.get('SENTRY_DSN', { infer: true }),
    environment: config.get('NODE_ENV', { infer: true }),
    release: config.get('SENTRY_RELEASE', { infer: true }),
    service: 'api',
  });
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  if (config.get('TELEGRAM_BOT_MODE', { infer: true }) === 'polling')
    app.get(BotService).startPolling();
  Logger.log(`API listening on :${port} (docs at /api/docs)`, 'Bootstrap');
}

void bootstrap();
