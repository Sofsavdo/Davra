import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { type Response } from 'express';
import { AdminGuard, CurrentAdmin } from '../admin/admin.guard';
import { type AdminPrincipal } from '../admin/admin.types';
import { toCsv } from '../admin/csv';
import { reportToRows, reportToXlsx } from './report-export';
import { type ReportKind, ReportsService } from './reports.service';

class RangeDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(366) days?: number;
  @IsOptional() @IsIn(['uz', 'ru', 'en']) lang?: 'uz' | 'ru' | 'en';
}

const KINDS: ReportKind[] = [
  'prizes',
  'ads',
  'finance',
  'moderation',
  'quality',
  'levels',
  'regions',
  'growth',
  'adimpact',
  'viral',
];
/** Who may read each report (it is the same data the matching section already shows). */
const NEEDS: Record<ReportKind, string> = {
  prizes: 'prizes.read',
  ads: 'analytics.read',
  finance: 'finance.read',
  moderation: 'moderation.read',
  quality: 'content.read',
  levels: 'analytics.read',
  regions: 'analytics.read',
  growth: 'analytics.read',
  adimpact: 'analytics.read',
  viral: 'analytics.read',
};

/** Prize, advertising and finance reports with Excel and CSV export (TZ 11.2). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  private kind(raw: string, admin: AdminPrincipal): ReportKind {
    if (!KINDS.includes(raw as ReportKind)) throw new BadRequestException('Unknown report');
    const kind = raw as ReportKind;
    if (!admin.permissions.has(NEEDS[kind])) throw new ForbiddenException('No permission');
    return kind;
  }

  @Get(':kind')
  show(@Param('kind') kind: string, @Query() q: RangeDto, @CurrentAdmin() admin: AdminPrincipal) {
    return this.reports.build(this.kind(kind, admin), q.days ?? 30);
  }

  @Get(':kind/export.xlsx')
  async xlsx(
    @Param('kind') kind: string,
    @Query() q: RangeDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Res() res: Response,
  ) {
    const k = this.kind(kind, admin);
    const buf = await reportToXlsx(await this.reports.build(k, q.days ?? 30), q.lang ?? 'uz');
    res.setHeader(
      'content-type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('content-disposition', `attachment; filename="davra-${k}.xlsx"`);
    res.send(buf);
  }

  @Get(':kind/export.csv')
  async csv(
    @Param('kind') kind: string,
    @Query() q: RangeDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Res() res: Response,
  ) {
    const k = this.kind(kind, admin);
    const body = toCsv(reportToRows(await this.reports.build(k, q.days ?? 30), q.lang ?? 'uz'));
    res.setHeader('content-type', 'text/csv; charset=utf-8');
    res.setHeader('content-disposition', `attachment; filename="davra-${k}.csv"`);
    res.send(body);
  }
}
