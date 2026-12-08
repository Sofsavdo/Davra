import {
  Controller,
  Get,
  Headers,
  Header,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { safeEqual } from '../common/crypto';
import { type EnvVars } from '../config/env';
import { MetricsService } from './metrics.service';

/** Scrape endpoint for Prometheus. Off (404) until METRICS_TOKEN is set; then bearer-token only. */
@ApiExcludeController()
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly metrics: MetricsService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  @Get()
  @Header('content-type', 'text/plain; version=0.0.4; charset=utf-8')
  async scrape(@Headers('authorization') auth?: string): Promise<string> {
    const token = this.config.get('METRICS_TOKEN', { infer: true });
    if (!token) throw new NotFoundException();
    if (!auth || !safeEqual(auth, `Bearer ${token}`)) throw new UnauthorizedException();
    return this.metrics.render();
  }
}
