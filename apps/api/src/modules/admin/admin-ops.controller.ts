import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Queue } from 'bullmq';
import { IsIn, IsOptional } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { BROADCAST, MAINTENANCE, NOTIFICATIONS } from '../../queues/queues.module';
import { AlertsService } from '../alerts/alerts.service';
import { AttentionService, LOW_STOCK } from '../alerts/attention.service';
import { AdminGuard, CurrentAdmin, Permissions } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';

class AlertListDto {
  @IsOptional() @IsIn(['live', 'resolved']) status?: 'live' | 'resolved';
}

/** What needs a human today, the alerts centre, and the health of the machinery (TZ 8.2.1, 8.2.13, Q55). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminOpsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attention: AttentionService,
    private readonly alerts: AlertsService,
    private readonly audit: AuditService,
    @Inject(NOTIFICATIONS) private readonly notifications: Queue,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
    @Inject(BROADCAST) private readonly broadcast: Queue,
  ) {}

  /** Counts only, no personal data. Each item names the section where it is handled. */
  @Get('attention')
  @Permissions('dashboard.read')
  async needed() {
    return { items: await this.attention.needed(), lowStockLimit: LOW_STOCK };
  }

  @Get('alerts')
  @Permissions('dashboard.read')
  async list(@Query() q: AlertListDto) {
    return { items: await this.alerts.list(q.status ?? 'live') };
  }

  /** The nav badge: alerts nobody has acknowledged yet. */
  @Get('alerts/summary')
  @Permissions('dashboard.read')
  async summary() {
    return { open: await this.alerts.openCount() };
  }

  @Post('alerts/:id/ack')
  @HttpCode(200)
  @Permissions('dashboard.read')
  async ack(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const ok = await this.alerts.ack(id, admin.id);
    if (ok)
      await this.audit.record(req, { action: 'alert.ack', targetType: 'alert', targetId: id });
    return { ok };
  }

  @Post('alerts/ack-all')
  @HttpCode(200)
  @Permissions('dashboard.read')
  async ackAll(@CurrentAdmin() admin: AdminPrincipal, @Req() req: AdminRequest) {
    const count = await this.alerts.ackAll(admin.id);
    await this.audit.record(req, {
      action: 'alert.ack_all',
      targetType: 'alert',
      after: { count },
    });
    return { count };
  }

  /** Re-checks every condition now instead of waiting for the next scheduled pass. */
  @Post('alerts/refresh')
  @HttpCode(200)
  @Permissions('dashboard.read')
  async refresh() {
    return this.alerts.scan();
  }

  /** Database, queues and partner connection in plain numbers. */
  @Get('system-health')
  @Permissions('dashboard.read')
  async health() {
    const started = Date.now();
    let dbOk = true;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbOk = false;
    }
    const dbMs = Date.now() - started;
    const queues = await Promise.all(
      (
        [
          ['notifications', this.notifications],
          ['maintenance', this.maintenance],
          ['broadcast', this.broadcast],
        ] as const
      ).map(async ([name, queue]) => {
        try {
          const c = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
          return {
            name,
            ok: true,
            waiting: c.waiting ?? 0,
            active: c.active ?? 0,
            delayed: c.delayed ?? 0,
            failed: c.failed ?? 0,
          };
        } catch {
          return { name, ok: false, waiting: 0, active: 0, delayed: 0, failed: 0 };
        }
      }),
    );
    const [batches, lastBatch] = await Promise.all([
      this.prisma.connectorBatch.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.connectorBatch.findFirst({ orderBy: { createdAt: 'desc' } }),
    ]);
    return {
      database: { ok: dbOk, ms: dbMs },
      queues,
      sellzen: {
        configured: Boolean(process.env.SELLZEN_API_URL && process.env.SELLZEN_PARTNER_KEY),
        batches: Object.fromEntries(batches.map((b) => [b.status, b._count._all])),
        lastOrderAt: lastBatch?.createdAt ?? null,
        lastStatus: lastBatch?.status ?? null,
      },
      uptimeSeconds: Math.round(process.uptime()),
    };
  }
}
