import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { type EnvVars } from './config/env';
import { MetricsService } from './metrics/metrics.service';

export const API_PREFIX = 'api/v1';

/** Shared HTTP setup used by main.ts and by integration tests, so tests run the real pipeline. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<EnvVars, true>>(ConfigService);

  // Behind a reverse proxy, req.ip must come from X-Forwarded-For of the trusted hops only.
  const hops = config.get('TRUST_PROXY_HOPS', { infer: true });
  if (hops > 0) (app as NestExpressApplication).set('trust proxy', hops);

  // The API only serves JSON (and the Swagger page): never sniffed, never framed, no referrer.
  (app as NestExpressApplication).disable('x-powered-by');
  app.use((_req: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // Request counts and latency for Prometheus (src/metrics): method and status class only.
  const metrics = app.get(MetricsService, { strict: false });
  app.use(
    (
      req: { method: string },
      res: { statusCode: number; on(event: 'finish', cb: () => void): void },
      next: () => void,
    ) => {
      const started = process.hrtime.bigint();
      res.on('finish', () =>
        metrics.observe(
          req.method,
          res.statusCode,
          Number(process.hrtime.bigint() - started) / 1e9,
        ),
      );
      next();
    },
  );

  // File uploads are the raw request body (checked by their first bytes in UploadsService). Only
  // these content types are read as raw bytes; every other request keeps the JSON parser.
  (app as NestExpressApplication).useBodyParser('raw', {
    type: ['application/octet-stream', 'application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
    limit: '6mb',
  });

  app.setGlobalPrefix(API_PREFIX);
  app.enableCors({
    origin: config
      .get('WEB_ORIGINS', { infer: true })
      .split(',')
      .map((o) => o.trim()),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const openApi = new DocumentBuilder()
    .setTitle('Davra API')
    .setDescription('REST API for the Davra Web App, Telegram Mini App and bot (TZ 9.4)')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, openApi));
}
