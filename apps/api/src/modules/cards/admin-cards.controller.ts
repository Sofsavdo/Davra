import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { type Prisma } from '../../generated/prisma/client';
import { parseStyle, parseUnlock } from './card-rules';

class TemplateDto {
  @IsIn(['greeting', 'result', 'recap']) kind!: string;
  @IsObject() names!: Record<string, string>;
  @IsObject() style!: Record<string, unknown>;
  @IsObject() unlock!: Record<string, unknown>;
  @IsOptional() @IsString() seasonCode?: string;
  @IsOptional() @IsInt() @Min(0) @Max(10000) sort?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
class CodeParam {
  @Matches(/^[a-z0-9_]{1,48}$/) code!: string;
}

/** Admin: card templates and their unlock rules (TZ 4.3, 8.2). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/cards')
export class AdminCardsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('templates')
  @Permissions('content.read')
  list() {
    return this.prisma.cardTemplate.findMany({ orderBy: [{ kind: 'asc' }, { sort: 'asc' }] });
  }

  @Put('templates/:code')
  @Permissions('content.write')
  async upsert(@Param() p: CodeParam, @Body() dto: TemplateDto, @Req() req: AdminRequest) {
    const style = parseStyle(dto.style);
    const unlock = parseUnlock(dto.unlock);
    const names = ['uz', 'ru', 'en'].every(
      (l) =>
        typeof dto.names[l] === 'string' && dto.names[l]!.length > 0 && dto.names[l]!.length <= 60,
    );
    if (!style || !unlock || !names) {
      throw new BadRequestException({
        code: 'CARD_TEMPLATE_INVALID',
        message: 'Colours, unlock rule and names in uz, ru and en are required',
      });
    }
    const before = await this.prisma.cardTemplate.findUnique({ where: { code: p.code } });
    const data = {
      kind: dto.kind,
      names: dto.names as Prisma.InputJsonObject,
      style: style as unknown as Prisma.InputJsonObject,
      unlock: unlock as unknown as Prisma.InputJsonObject,
      seasonCode: dto.seasonCode ?? null,
      sort: dto.sort ?? 0,
      active: dto.active ?? true,
    };
    const row = await this.prisma.cardTemplate.upsert({
      where: { code: p.code },
      create: { code: p.code, ...data },
      update: data,
    });
    await this.audit.record(req, {
      action: 'cards.template_upsert',
      targetType: 'card_template',
      targetId: row.id,
      before: before ? { unlock: before.unlock, active: before.active } : undefined,
      after: { unlock, active: row.active },
    });
    return row;
  }
}
