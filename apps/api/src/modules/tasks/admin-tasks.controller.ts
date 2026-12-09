import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { type TaskKind } from '../../generated/prisma/client';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { CHANNEL_RE, TasksAdminService } from './tasks-admin.service';

class TaskDto {
  @IsIn(['telegram_channel', 'instagram']) kind!: TaskKind;
  /** Null or absent = a platform (Davra) task. */
  @IsOptional() @IsUUID() sponsorId?: string | null;
  @IsOptional() @IsUUID() campaignId?: string | null;
  /** Telegram: `@username` or a `-100…` id. */
  @IsOptional() @IsString() @MaxLength(64) channel?: string | null;
  /** The link people open; a public channel's link is filled in when empty. */
  @IsOptional() @IsString() @MaxLength(300) url?: string | null;
  /** `{ uz, ru?, en? }` */
  @IsObject() titles!: Record<string, string>;
  @IsInt() @Min(0) @Max(1000) xp!: number;
  /** Mandatory before creating own content (platform Telegram channel only, TZ 5.1). */
  @IsBoolean() required!: boolean;
  @IsBoolean() active!: boolean;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(100_000_000) maxCompletions?: number | null;
  @IsOptional() @IsInt() @Min(-1000) @Max(1000) sort?: number;
}

class BotCheckDto {
  @Matches(CHANNEL_RE) channel!: string;
}

/** Tasks and the mandatory channel (TZ 8.2 "Kanal gate"). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/tasks')
export class AdminTasksController {
  constructor(
    private readonly tasks: TasksAdminService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permissions('campaigns.read')
  list() {
    return this.tasks.list();
  }

  /** Sponsors and campaigns a task can belong to. */
  @Get('options')
  @Permissions('campaigns.read')
  options() {
    return this.tasks.options();
  }

  @Post()
  @Permissions('campaigns.write')
  async create(@Body() dto: TaskDto, @Req() req: AdminRequest) {
    const row = await this.tasks.create(dto);
    await this.audit.record(req, {
      action: 'task.create',
      targetType: 'sponsor_task',
      targetId: row.id,
      after: {
        kind: row.kind,
        channel: row.channel,
        url: row.url,
        xp: row.xp,
        required: row.required,
      },
    });
    return row;
  }

  @Put(':id')
  @Permissions('campaigns.write')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TaskDto,
    @Req() req: AdminRequest,
  ) {
    const row = await this.tasks.update(id, dto);
    await this.audit.record(req, {
      action: 'task.update',
      targetType: 'sponsor_task',
      targetId: id,
      after: { xp: row.xp, required: row.required, active: row.active, url: row.url },
    });
    return row;
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('campaigns.write')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    await this.tasks.remove(id);
    await this.audit.record(req, {
      action: 'task.delete',
      targetType: 'sponsor_task',
      targetId: id,
    });
  }

  /** Is the bot an administrator of the channel (needed for every check)? */
  @Post('bot-check')
  @HttpCode(200)
  @Permissions('campaigns.read')
  botCheck(@Body() dto: BotCheckDto) {
    return this.tasks.botCheck(dto.channel);
  }
}
