import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { toCsv } from '../admin/csv';
import { AnalyticsReportService } from './analytics-report.service';

class RangeDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) days?: number;
}

/** Aggregated product analytics (TZ 11, 8.2.11). No personal data, so Analyst may read and export. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/analytics')
export class AdminAnalyticsController {
  constructor(private readonly report: AnalyticsReportService) {}

  @Get('overview')
  @Permissions('analytics.read')
  overview(@Query() q: RangeDto) {
    return this.report.overview(q.days ?? 14);
  }

  @Get('export.csv')
  @Permissions('analytics.export')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="davra-analytics.csv"')
  async export(@Query() q: RangeDto) {
    return toCsv(this.report.toRows(await this.report.overview(q.days ?? 14)));
  }
}
