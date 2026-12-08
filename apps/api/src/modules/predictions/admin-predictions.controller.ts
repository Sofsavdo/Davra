import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDate, IsInt, IsObject, IsUUID, Matches, Max, Min } from 'class-validator';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { MAX_XP } from './prediction-rules';
import { PredictionsService } from './predictions.service';

class IdParam {
  @Matches(/^[A-Za-z0-9]{10}$/) id!: string;
}
class CreateDto {
  /** `{ uz, ru?, en? }` */
  @IsObject() titles!: Record<string, string>;
  /** Each item `{ uz, ru?, en? }`, 2-6 items. */
  @IsArray() options!: Record<string, string>[];
  @Type(() => Date) @IsDate() closesAt!: Date;
  @IsInt() @Min(1) @Max(MAX_XP) xpReward!: number;
}
class ResolveDto {
  @IsUUID() optionId!: string;
}

/** TAXMIN admin (TZ 4.7, 8.2): create an event, name the result, cancel. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/predictions')
export class AdminPredictionsController {
  constructor(
    private readonly predictions: PredictionsService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permissions('content.read')
  list() {
    return this.predictions.adminList();
  }

  @Post()
  @Permissions('content.write')
  async create(@Body() dto: CreateDto, @Req() req: AdminRequest) {
    const out = await this.predictions.create(dto);
    await this.audit.record(req, {
      action: 'prediction.create',
      targetType: 'prediction_event',
      targetId: out.publicId,
      after: { xpReward: dto.xpReward, closesAt: dto.closesAt },
    });
    return out;
  }

  @Post(':id/resolve')
  @Permissions('content.write')
  async resolve(@Param() p: IdParam, @Body() dto: ResolveDto, @Req() req: AdminRequest) {
    const out = await this.predictions.resolve(p.id, dto.optionId);
    await this.audit.record(req, {
      action: 'prediction.resolve',
      targetType: 'prediction_event',
      targetId: p.id,
      after: { optionId: dto.optionId, granted: out.granted },
    });
    return out;
  }

  @Post(':id/cancel')
  @Permissions('content.write')
  async cancel(@Param() p: IdParam, @Req() req: AdminRequest) {
    const out = await this.predictions.cancel(p.id);
    await this.audit.record(req, {
      action: 'prediction.cancel',
      targetType: 'prediction_event',
      targetId: p.id,
    });
    return out;
  }
}
