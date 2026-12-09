import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { SettingsService } from '../settings/settings.service';
import { RecommendationsService } from './recommendations.service';

class PeriodQuery {
  @IsIn(['day', 'week']) period!: 'day' | 'week';
}

class AwardDto {
  /** One id gives one prize; several give prizes to a whole group at once. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsUUID('all', { each: true }) ids!: string[];
}

class DismissDto {
  @IsString() @MinLength(3) @MaxLength(200) reason!: string;
}

class ConfigDto {
  @IsOptional() @IsInt() @Min(0) @Max(100) dayVip?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) dayPremium?: number;
  @IsOptional() @IsInt() @Min(0) @Max(500) dayStarter?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) weekVip?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) weekPremium?: number;
  @IsOptional() @IsInt() @Min(0) @Max(500) weekStarter?: number;
  @IsOptional() @IsInt() @Min(0) @Max(50) minInvites?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) minXp?: number;
  @IsOptional() @IsInt() @Min(0) @Max(10_000) inviteWeight?: number;
  @IsOptional() @IsUUID() prizeVip?: string;
  @IsOptional() @IsUUID() prizePremium?: string;
  @IsOptional() @IsUUID() prizeStarter?: string;
}

const SETTING_OF: Record<keyof ConfigDto, string> = {
  dayVip: 'rec.day_vip',
  dayPremium: 'rec.day_premium',
  dayStarter: 'rec.day_starter',
  weekVip: 'rec.week_vip',
  weekPremium: 'rec.week_premium',
  weekStarter: 'rec.week_starter',
  minInvites: 'rec.min_invites',
  minXp: 'rec.min_xp',
  inviteWeight: 'rec.invite_weight',
  prizeVip: 'rec.prize_vip',
  prizePremium: 'rec.prize_premium',
  prizeStarter: 'rec.prize_starter',
};

/** Admin: who is recommended for a prize, and giving it (Q109). */
@ApiTags('admin-recommendations')
@UseGuards(AdminGuard)
@Controller('admin/recommendations')
export class RecommendationsController {
  constructor(
    private readonly recommendations: RecommendationsService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Waiting people of daily or weekly lists, grouped by period on the client. Closed periods are frozen on first read. */
  @Get()
  @Permissions('recommendations.read')
  async list(@Query() q: PeriodQuery) {
    await this.recommendations.ensureSnapshots();
    return { items: await this.recommendations.pending(q.period) };
  }

  /** The people who already got a prize through the lists. */
  @Get('awarded')
  @Permissions('recommendations.read')
  async awarded() {
    return { items: await this.recommendations.awarded() };
  }

  /** The running day or week: standings so far with every rule shown, nobody is frozen here. */
  @Get('live')
  @Permissions('recommendations.read')
  async live(@Query() q: PeriodQuery) {
    const key = this.recommendations.currentKey(q.period);
    const { rows } = await this.recommendations.standings(q.period, key);
    return { periodKey: key, items: rows.slice(0, 100) };
  }

  @Get('config')
  @Permissions('recommendations.read')
  config() {
    return this.recommendations.config();
  }

  @Put('config')
  @Permissions('settings.write')
  async setConfig(
    @Body() dto: ConfigDto,
    @Req() req: AdminRequest,
    @CurrentAdmin() admin: AdminPrincipal,
  ) {
    await this.recommendations.assertPrizes(
      [dto.prizeVip, dto.prizePremium, dto.prizeStarter].filter((v): v is string => !!v),
    );
    const before = await this.recommendations.config();
    for (const [field, value] of Object.entries(dto)) {
      if (value !== undefined) {
        await this.settings.set(
          SETTING_OF[field as keyof ConfigDto]!,
          value as number | string,
          admin.id,
        );
      }
    }
    await this.audit.record(req, {
      action: 'recommendations.config',
      targetType: 'settings',
      before,
      after: dto,
    });
    return this.recommendations.config();
  }

  /** Gives the prize to one person or to a group. Needs the 2FA code. */
  @Post('award')
  @HttpCode(200)
  @Permissions('recommendations.award')
  @RequireReauth()
  async award(
    @Body() dto: AwardDto,
    @Req() req: AdminRequest,
    @CurrentAdmin() admin: AdminPrincipal,
  ) {
    const results = await this.recommendations.award(dto.ids, admin.id);
    await this.audit.record(req, {
      action: 'recommendations.award',
      targetType: 'prize_recommendation',
      after: { ids: dto.ids, given: results.filter((r) => r.ok).length },
    });
    return { results };
  }

  @Post(':id/dismiss')
  @HttpCode(200)
  @Permissions('recommendations.award')
  async dismiss(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DismissDto,
    @Req() req: AdminRequest,
    @CurrentAdmin() admin: AdminPrincipal,
  ) {
    await this.recommendations.dismiss(id, admin.id, dto.reason);
    await this.audit.record(req, {
      action: 'recommendations.dismiss',
      targetType: 'prize_recommendation',
      targetId: id,
      after: { reason: dto.reason },
    });
    return { ok: true };
  }
}
