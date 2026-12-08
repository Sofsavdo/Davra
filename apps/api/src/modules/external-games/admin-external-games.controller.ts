import { Body, Controller, Get, Param, Put, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { ExternalGamesService } from './external-games.service';

class CodeParam {
  @Matches(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/) code!: string;
}
class UpsertDto {
  @IsObject() titles!: Record<string, string>;
  @IsString() @MaxLength(500) url!: string;
  @IsString() @MaxLength(2000) publicKey!: string;
  @IsOptional() @IsInt() @Min(1) @Max(100_000_000) maxScore?: number;
  @IsOptional() @IsInt() @Min(0) @Max(3_600_000) minDurationMs?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000) xpReward?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @Type(() => Date) @IsDate() licenseFrom?: Date;
  @IsOptional() @Type(() => Date) @IsDate() licenseUntil?: Date;
  @IsOptional() @IsObject() adRights?: { adsAllowed?: boolean; notes?: string };
  @IsOptional() @IsString() @MaxLength(1000) licenseNote?: string;
}

/** Provider game records and licences (TZ 4.8, 8.2). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/external-games')
export class AdminExternalGamesController {
  constructor(
    private readonly games: ExternalGamesService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permissions('content.read')
  list() {
    return this.games.adminList();
  }

  @Put(':code')
  @Permissions('content.write')
  async upsert(@Param() p: CodeParam, @Body() dto: UpsertDto, @Req() req: AdminRequest) {
    const out = await this.games.upsert(p.code, dto);
    await this.audit.record(req, {
      action: 'external_game.upsert',
      targetType: 'external_game',
      targetId: p.code,
      after: {
        url: dto.url,
        active: dto.active ?? false,
        licenseUntil: dto.licenseUntil ?? null,
        adRights: dto.adRights ?? {},
      },
    });
    return out;
  }
}
