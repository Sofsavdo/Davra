import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { type EnvVars } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const port = app.get<ConfigService<EnvVars, true>>(ConfigService).get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(`API listening on :${port} (docs at /api/docs)`, 'Bootstrap');
}

void bootstrap();
