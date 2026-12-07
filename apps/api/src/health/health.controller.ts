import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Redis } from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';

type Check = 'ok' | 'fail';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Liveness: the process is up. Never touches dependencies. */
  @Get()
  @ApiOkResponse({ description: 'Process is alive' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness: the database and Redis answer. Returns 503 when any dependency fails. */
  @Get('ready')
  @ApiOkResponse({ description: 'All dependencies are reachable' })
  @ApiServiceUnavailableResponse({ description: 'At least one dependency is down' })
  async ready(
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ status: Check; checks: { database: Check; redis: Check } }> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()]);
    const status: Check = database === 'ok' && redis === 'ok' ? 'ok' : 'fail';
    if (status === 'fail') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status, checks: { database, redis } };
  }

  private async checkDatabase(): Promise<Check> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'ok';
    } catch {
      return 'fail';
    }
  }

  private async checkRedis(): Promise<Check> {
    try {
      return (await this.redis.ping()) === 'PONG' ? 'ok' : 'fail';
    } catch {
      return 'fail';
    }
  }
}
