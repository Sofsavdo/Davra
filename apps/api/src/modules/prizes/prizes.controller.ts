import {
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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { randomToken } from '../../common/crypto';
import { type EnvVars } from '../../config/env';
import { seal } from '../../common/secret-box';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { DEEP_LINK_PATTERN } from './deep-link';
import { PrizeLifecycleService } from './prize-lifecycle.service';
import { PrizesService } from './prizes.service';
import { VoucherAssignmentService } from './voucher-assignment.service';

const KINDS = [
  'voucher_code',
  'promo_code',
  'discount_code',
  'digital_subscription',
  'course',
  'physical',
] as const;

class PrizeDto {
  @IsUUID() sponsorId!: string;
  @Matches(/^[a-z0-9_-]{2,32}$/) code!: string;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsOptional() @IsIn(KINDS) kind?: (typeof KINDS)[number];
  @IsInt() @Min(1) @Max(3650) validityDays!: number;
  @IsOptional() @IsString() @MaxLength(300) @Matches(DEEP_LINK_PATTERN) deepLinkTemplate?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() reviewRequired?: boolean;
  @IsOptional() @IsIn(['auto', 'manual']) limitMode?: 'auto' | 'manual';
  @IsOptional() @IsNumber() @Min(0) @Max(10) kCoef?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) dailyMin?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) dailyMax?: number;
  @IsOptional() @IsDateString() endsOn?: string;
}

class VoucherListQuery {
  @IsOptional()
  @IsIn(['available', 'assigned', 'delivered', 'redeemed', 'expired', 'revoked', 'failed'])
  status?: string;
}

class ImportDto {
  @IsString() @MaxLength(200) filename!: string;
  @IsString() @MaxLength(4_000_000) csv!: string;
}

class LimitDto {
  @IsInt() @Min(0) @Max(1_000_000) dailyLimit!: number;
}

class RevokeDto {
  @IsString() @MinLength(3) @MaxLength(120) reason!: string;
}

/** Admin: prizes, stock, voucher import and the daily limit (TZ 6, 8.2.9). */
@ApiTags('admin-prizes')
@UseGuards(AdminGuard)
@Controller('admin')
export class PrizesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prizes: PrizesService,
    private readonly assignment: VoucherAssignmentService,
    private readonly audit: AuditService,
    private readonly lifecycle: PrizeLifecycleService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  @Get('prizes')
  @Permissions('prizes.read')
  async list() {
    const rows = await this.prisma.prize.findMany({
      include: { sponsor: { select: { name: true } }, inventory: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      items: rows.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        kind: p.kind,
        sponsorName: p.sponsor.name,
        validityDays: p.validityDays,
        active: p.active,
        limitMode: p.limitMode,
        total: p.inventory?.total ?? 0,
        remaining: p.inventory?.remaining ?? 0,
      })),
    };
  }

  @Get('prizes/:id')
  @Permissions('prizes.read')
  async one(@Param('id', ParseUUIDPipe) id: string) {
    const prize = await this.prisma.prize.findUnique({
      where: { id },
      include: { inventory: true },
    });
    if (!prize) throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Not found' });
    const today = await this.prisma.prizeDailyLimit.findFirst({
      where: { prizeId: id },
      orderBy: { day: 'desc' },
    });
    return {
      ...prize,
      inventory: await this.prizes.inventory(id),
      autoLimitNow: await this.assignment.autoLimit(prize),
      latestLimit: today,
    };
  }

  /** Vouchers of one prize (holder and state, no codes) so staff can revoke or mark one as used. */
  @Get('prizes/:id/vouchers')
  @Permissions('prizes.read')
  async vouchers(@Param('id', ParseUUIDPipe) id: string, @Query() q: VoucherListQuery) {
    return { items: await this.prizes.listVouchers(id, q.status) };
  }

  @Post('prizes')
  @Permissions('prizes.write')
  async create(@Body() dto: PrizeDto, @Req() req: AdminRequest) {
    try {
      const created = await this.prisma.prize.create({
        data: {
          ...dto,
          endsOn: dto.endsOn ? new Date(dto.endsOn) : undefined,
          inventory: { create: {} },
        },
      });
      await this.audit.record(req, {
        action: 'prize.create',
        targetType: 'prize',
        targetId: created.id,
        after: { code: dto.code, sponsorId: dto.sponsorId },
      });
      return { id: created.id };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'PRIZE_EXISTS', message: 'This code is already used' });
      }
      throw error;
    }
  }

  @Put('prizes/:id')
  @Permissions('prizes.write')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PrizeDto,
    @Req() req: AdminRequest,
  ) {
    const before = await this.prisma.prize.findUnique({ where: { id } });
    if (!before) throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Not found' });
    const { sponsorId: _ignored, ...data } = dto;
    await this.prisma.prize.update({
      where: { id },
      data: { ...data, endsOn: dto.endsOn ? new Date(dto.endsOn) : null },
    });
    await this.audit.record(req, {
      action: 'prize.update',
      targetType: 'prize',
      targetId: id,
      before: { name: before.name, validityDays: before.validityDays, limitMode: before.limitMode },
      after: { name: dto.name, validityDays: dto.validityDays, limitMode: dto.limitMode },
    });
    return { ok: true };
  }

  /** Mass import of codes is a critical action: it needs the second confirmation (TZ 8.2). */
  @Post('prizes/:id/vouchers/import')
  @HttpCode(200)
  @Permissions('vouchers.import')
  @RequireReauth()
  async importVouchers(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ImportDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const result = await this.prizes.importCsv(id, dto.filename, dto.csv, admin.id);
    await this.audit.record(req, {
      action: 'voucher.import',
      targetType: 'prize',
      targetId: id,
      after: { filename: dto.filename, ...result },
    });
    return result;
  }

  /** Today's number: confirms the formula's result or sets it by hand (TZ 6.6). */
  @Post('prizes/:id/daily-limit')
  @HttpCode(200)
  @Permissions('prizes.write')
  async setLimit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LimitDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    await this.prizes.setTodayLimit(id, dto.dailyLimit, admin.id);
    await this.audit.record(req, {
      action: 'prize.daily_limit',
      targetType: 'prize',
      targetId: id,
      after: { dailyLimit: dto.dailyLimit },
    });
    return { ok: true };
  }

  @Post('vouchers/:id/revoke')
  @HttpCode(200)
  @Permissions('prizes.write')
  @RequireReauth()
  async revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    await this.prizes.revoke(id, admin.id, dto.reason);
    await this.audit.record(req, {
      action: 'voucher.revoke',
      targetType: 'voucher',
      targetId: id,
      after: { reason: dto.reason },
    });
    return { ok: true };
  }

  /** Manual "this code was used" mark when the sponsor has no webhook (TZ 6.7 step 5). */
  @Post('vouchers/:id/redeem')
  @HttpCode(200)
  @Permissions('prizes.write')
  async redeem(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const result = await this.lifecycle.redeem(id, { type: 'admin', id: admin.id });
    await this.audit.record(req, { action: 'voucher.redeem', targetType: 'voucher', targetId: id });
    return result;
  }

  /** Issues a new webhook secret; it is shown once and stored encrypted (rotating replaces it). */
  @Post('prizes/:id/webhook-secret')
  @HttpCode(200)
  @Permissions('prizes.write')
  @RequireReauth()
  async webhookSecret(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    const secret = randomToken(32);
    const res = await this.prisma.prize.updateMany({
      where: { id },
      data: {
        webhookSecretEnc: seal(
          secret,
          this.config.get('TOKEN_PEPPER', { infer: true }),
          'prize-webhook-secret',
        ),
      },
    });
    if (res.count === 0) {
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });
    }
    await this.audit.record(req, {
      action: 'prize.webhook_secret',
      targetType: 'prize',
      targetId: id,
    });
    return { secret };
  }
}
