import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Broadcast, type BroadcastStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { WordFilterService } from '../moderation/word-filter.service';
import { SettingsService } from '../settings/settings.service';
import { BroadcastEngineService } from './broadcast-engine.service';
import { BroadcastDto, SegmentDto, StartDto } from './dto';

const EDITABLE: BroadcastStatus[] = ['draft'];

/** Broadcast center (TZ 5.2, 8.2.7): template, segment, schedule, speed mode, queue state, report. */
@ApiTags('admin-broadcasts')
@UseGuards(AdminGuard)
@Controller('admin/broadcasts')
export class BroadcastsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: BroadcastEngineService,
    private readonly settings: SettingsService,
    private readonly words: WordFilterService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permissions('broadcast.read')
  async list() {
    const rows = await this.prisma.broadcast.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items: rows.map((b) => this.view(b)) };
  }

  @Get(':id')
  @Permissions('broadcast.read')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const b = await this.require(id);
    return {
      ...this.view(b),
      content: b.content,
      imageUrl: b.imageUrl,
      report: await this.engine.report(id),
    };
  }

  /** How many people the segment reaches right now (before sending). */
  @Post('audience')
  @HttpCode(200)
  @Permissions('broadcast.read')
  async audienceSize(@Body() dto: SegmentDto) {
    return { count: await this.engine.audienceCount(dto) };
  }

  @Post()
  @Permissions('broadcast.write')
  async create(
    @Body() dto: BroadcastDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    await this.validate(dto);
    const created = await this.prisma.broadcast.create({
      data: {
        name: dto.name,
        content: dto.content as unknown as Prisma.InputJsonValue,
        imageUrl: dto.imageUrl ?? null,
        segment: (dto.segment ?? {}) as Prisma.InputJsonValue,
        paid: dto.paid ?? false,
        campaignId: dto.campaignId ?? null,
        createdById: admin.id,
      },
    });
    await this.audit.record(req, {
      action: 'broadcast.create',
      targetType: 'broadcast',
      targetId: created.id,
      after: { name: created.name, segment: created.segment, paid: created.paid },
    });
    return { id: created.id };
  }

  @Put(':id')
  @Permissions('broadcast.write')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BroadcastDto,
    @Req() req: AdminRequest,
  ) {
    const before = await this.require(id);
    if (!EDITABLE.includes(before.status)) this.locked();
    await this.validate(dto);
    await this.prisma.broadcast.update({
      where: { id },
      data: {
        name: dto.name,
        content: dto.content as unknown as Prisma.InputJsonValue,
        imageUrl: dto.imageUrl ?? null,
        segment: (dto.segment ?? {}) as Prisma.InputJsonValue,
        paid: dto.paid ?? false,
        campaignId: dto.campaignId ?? null,
      },
    });
    await this.audit.record(req, {
      action: 'broadcast.update',
      targetType: 'broadcast',
      targetId: id,
      before: { name: before.name, segment: before.segment, paid: before.paid },
      after: { name: dto.name, segment: dto.segment ?? {}, paid: dto.paid ?? false },
    });
    return { ok: true };
  }

  /** Mass sending is a critical action: it needs the second confirmation (TZ 8.2). */
  @Post(':id/start')
  @HttpCode(200)
  @Permissions('broadcast.write')
  @RequireReauth()
  async start(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StartDto,
    @Req() req: AdminRequest,
  ) {
    const b = await this.require(id);
    if (b.status !== 'draft') this.locked();
    if (b.paid && (await this.settings.get('broadcast.paid_mode')) !== 1) {
      throw new BadRequestException({
        code: 'PAID_MODE_DISABLED',
        message: 'Paid broadcast mode is switched off in settings',
      });
    }
    const at = dto.scheduledAt ? new Date(dto.scheduledAt) : new Date();
    await this.prisma.broadcast.update({
      where: { id },
      data: { status: 'scheduled', scheduledAt: at },
    });
    await this.audit.record(req, {
      action: 'broadcast.start',
      targetType: 'broadcast',
      targetId: id,
      after: { scheduledAt: at.toISOString(), paid: b.paid },
    });
    return { ok: true };
  }

  @Post(':id/pause')
  @HttpCode(200)
  @Permissions('broadcast.write')
  async pause(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    return this.move(id, ['sending'], 'paused', 'broadcast.pause', req);
  }

  @Post(':id/resume')
  @HttpCode(200)
  @Permissions('broadcast.write')
  async resume(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    return this.move(id, ['paused'], 'sending', 'broadcast.resume', req);
  }

  /** Stops the queue; messages not yet sent are dropped, sent ones stay in the report. */
  @Post(':id/cancel')
  @HttpCode(200)
  @Permissions('broadcast.write')
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    const result = await this.move(
      id,
      ['draft', 'scheduled', 'sending', 'paused'],
      'cancelled',
      'broadcast.cancel',
      req,
    );
    await this.prisma.broadcastDelivery.updateMany({
      where: { broadcastId: id, status: 'queued' },
      data: { status: 'skipped', reason: 'cancelled' },
    });
    return result;
  }

  private async move(
    id: string,
    from: BroadcastStatus[],
    to: BroadcastStatus,
    action: string,
    req: AdminRequest,
  ) {
    const b = await this.require(id);
    if (!from.includes(b.status)) this.locked();
    const moved = await this.prisma.broadcast.updateMany({
      where: { id, status: b.status },
      data: { status: to, ...(to === 'cancelled' ? { finishedAt: new Date() } : {}) },
    });
    if (moved.count === 0) this.locked();
    await this.audit.record(req, {
      action,
      targetType: 'broadcast',
      targetId: id,
      before: { status: b.status },
      after: { status: to },
    });
    return { ok: true };
  }

  private async validate(dto: BroadcastDto): Promise<void> {
    for (const [lang, c] of Object.entries(dto.content)) {
      if (!c) continue;
      const checked = await this.words.check(c.text, {
        maxLength: 900,
        allowLinks: true,
        allowPhones: true,
      });
      if (!checked.ok) {
        throw new BadRequestException({
          code: 'CREATIVE_REJECTED',
          message: 'Broadcast text is not allowed',
          details: { lang, reasons: checked.reasons },
        });
      }
      if (Boolean(c.buttonText) !== Boolean(c.buttonUrl)) {
        throw new BadRequestException({
          code: 'BUTTON_INCOMPLETE',
          message: 'A button needs both text and URL',
        });
      }
      if (c.buttonUrl && !/^https:\/\/[^\s]+$/i.test(c.buttonUrl)) {
        throw new BadRequestException({ code: 'URL_INVALID', message: 'Button URL must be https' });
      }
    }
    if (dto.imageUrl && !/^https:\/\/[^\s]+$/i.test(dto.imageUrl)) {
      throw new BadRequestException({ code: 'URL_INVALID', message: 'Image URL must be https' });
    }
  }

  private locked(): never {
    throw new ConflictException({
      code: 'BROADCAST_LOCKED',
      message: 'This broadcast cannot be changed in its current state',
    });
  }

  private async require(id: string): Promise<Broadcast> {
    const b = await this.prisma.broadcast.findUnique({ where: { id } });
    if (!b) throw new NotFoundException({ code: 'BROADCAST_NOT_FOUND', message: 'Not found' });
    return b;
  }

  private view(b: Broadcast) {
    return {
      id: b.id,
      name: b.name,
      status: b.status,
      paid: b.paid,
      segment: b.segment,
      scheduledAt: b.scheduledAt,
      startedAt: b.startedAt,
      finishedAt: b.finishedAt,
      createdAt: b.createdAt,
    };
  }
}
