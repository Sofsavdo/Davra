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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  type CampaignFormat,
  type CampaignStatus,
  type SponsorStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { SPONSOR_ROLE_CODES } from '../admin/admin.constants';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { hashPassword, passwordProblem } from '../admin/password';
import { AdsService } from '../ads/ads.service';
import { GateService } from '../gate/gate.service';
import { CampaignsService } from './campaigns.service';
import { FORMATS, SponsorProfileDto } from './dto';

class ListQueryDto {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected', 'suspended']) status?: SponsorStatus;
}

class SponsorDecisionDto {
  @IsIn(['approve', 'reject', 'suspend', 'reinstate']) decision!:
    'approve' | 'reject' | 'suspend' | 'reinstate';
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class CabinetUserDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(1) @MaxLength(64) displayName!: string;
  @IsString() @MaxLength(200) password!: string;
  @IsIn(SPONSOR_ROLE_CODES) roleCode!: (typeof SPONSOR_ROLE_CODES)[number];
}

class PriceDto {
  @IsIn(['per_1000', 'per_action', 'per_day', 'fixed']) unit!:
    'per_1000' | 'per_action' | 'per_day' | 'fixed';
  @IsInt() @Min(0) @Max(2_000_000_000) unitPriceUzs!: number;
  @IsInt() @Min(1) @Max(2_000_000_000) minQuantity!: number;
  @IsOptional() active?: boolean;
}

class CampaignListDto {
  @IsOptional()
  @IsIn(['draft', 'submitted', 'returned', 'approved', 'active', 'paused', 'finished', 'rejected'])
  status?: CampaignStatus;
  @IsOptional() @Type(() => String) @IsString() sponsorId?: string;
}

class CampaignDecisionDto {
  @IsIn(['approve', 'return', 'reject']) decision!: 'approve' | 'return' | 'reject';
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  /** Admin may correct the computed price when approving (TZ 5.3 step 5). */
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) priceUzs?: number;
}

/** Sponsors, price list and campaign review (TZ 5.3, 8.2.4). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminSponsorsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly campaigns: CampaignsService,
    private readonly gate: GateService,
    private readonly ads: AdsService,
  ) {}

  // ------------------------------------------------------------------ sponsors

  @Get('sponsors')
  @Permissions('sponsors.read')
  list(@Query() q: ListQueryDto) {
    return this.prisma.sponsor.findMany({
      where: { status: q.status },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  @Get('sponsors/:id')
  @Permissions('sponsors.read')
  async one(@Param('id', ParseUUIDPipe) id: string) {
    const sponsor = await this.prisma.sponsor.findUnique({
      where: { id },
      include: {
        users: { select: { id: true, email: true, displayName: true, status: true } },
        campaigns: { select: { id: true, name: true, format: true, status: true, priceUzs: true } },
      },
    });
    if (!sponsor) throw new NotFoundException({ code: 'SPONSOR_NOT_FOUND', message: 'Not found' });
    return sponsor;
  }

  /** An admin creating a sponsor skips the application step (TZ 5.3 step 1). */
  @Post('sponsors')
  @HttpCode(201)
  @Permissions('sponsors.write')
  async create(@Body() dto: SponsorProfileDto, @Req() req: AdminRequest) {
    const created = await this.prisma.sponsor.create({
      data: {
        ...dto,
        contractUntil: dto.contractUntil ? new Date(dto.contractUntil) : undefined,
        status: 'approved',
      },
    });
    await this.audit.record(req, {
      action: 'sponsor.create',
      targetType: 'sponsor',
      targetId: created.id,
      after: { name: created.name },
    });
    return { id: created.id };
  }

  @Put('sponsors/:id')
  @Permissions('sponsors.write')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SponsorProfileDto,
    @Req() req: AdminRequest,
  ) {
    const before = await this.requireSponsor(id);
    await this.prisma.sponsor.update({
      where: { id },
      data: { ...dto, contractUntil: dto.contractUntil ? new Date(dto.contractUntil) : null },
    });
    await this.audit.record(req, {
      action: 'sponsor.update',
      targetType: 'sponsor',
      targetId: id,
      before: { name: before.name, contractUntil: before.contractUntil, taxId: before.taxId },
      after: { name: dto.name, contractUntil: dto.contractUntil, taxId: dto.taxId },
    });
    return { ok: true };
  }

  @Post('sponsors/:id/decide')
  @HttpCode(200)
  @Permissions('sponsors.write')
  async decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SponsorDecisionDto,
    @Req() req: AdminRequest,
  ) {
    const sponsor = await this.requireSponsor(id);
    const target: Record<typeof dto.decision, { from: SponsorStatus[]; to: SponsorStatus }> = {
      approve: { from: ['pending'], to: 'approved' },
      reject: { from: ['pending'], to: 'rejected' },
      suspend: { from: ['approved'], to: 'suspended' },
      reinstate: { from: ['suspended'], to: 'approved' },
    };
    const rule = target[dto.decision];
    if (!rule.from.includes(sponsor.status)) {
      throw new ConflictException({ code: 'SPONSOR_STATE', message: 'Not allowed in this state' });
    }
    await this.prisma.sponsor.update({
      where: { id },
      data: { status: rule.to, reviewNote: dto.note ?? null },
    });
    await this.audit.record(req, {
      action: `sponsor.${dto.decision}`,
      targetType: 'sponsor',
      targetId: id,
      before: { status: sponsor.status },
      after: { status: rule.to, note: dto.note },
    });
    return { status: rule.to };
  }

  /** Creates a cabinet login for a sponsor employee; the temporary password must be changed at once. */
  @Post('sponsors/:id/users')
  @HttpCode(201)
  @Permissions('sponsors.write')
  @RequireReauth()
  async addUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CabinetUserDto,
    @CurrentAdmin() actor: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const sponsor = await this.requireSponsor(id);
    if (sponsor.status !== 'approved') {
      throw new ConflictException({
        code: 'SPONSOR_NOT_APPROVED',
        message: 'Approve the sponsor first',
      });
    }
    if (passwordProblem(dto.password)) {
      throw new BadRequestException({
        code: 'PASSWORD_WEAK',
        message: 'Choose a stronger password',
      });
    }
    const email = dto.email.trim().toLowerCase();
    if (await this.prisma.adminUser.findUnique({ where: { email } })) {
      throw new ConflictException({ code: 'ADMIN_EXISTS', message: 'E-mail is already used' });
    }
    const role = await this.prisma.role.findUniqueOrThrow({ where: { code: dto.roleCode } });
    const user = await this.prisma.adminUser.create({
      data: {
        email,
        displayName: dto.displayName,
        passwordHash: await hashPassword(dto.password),
        mustChangePassword: true,
        sponsorId: id,
        roles: { create: [{ roleId: role.id, grantedBy: actor.id }] },
      },
    });
    await this.audit.record(req, {
      action: 'sponsor.user.create',
      targetType: 'sponsor',
      targetId: id,
      after: { email, role: dto.roleCode },
    });
    return { id: user.id };
  }

  // ------------------------------------------------------------------ price list

  @Get('price-list')
  @Permissions('campaigns.read')
  prices() {
    return this.prisma.priceItem.findMany({ orderBy: { format: 'asc' } });
  }

  @Put('price-list/:format')
  @Permissions('campaigns.write')
  async setPrice(
    @Param('format') format: string,
    @Body() dto: PriceDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    if (!(FORMATS as readonly string[]).includes(format)) {
      throw new NotFoundException({ code: 'FORMAT_NOT_FOUND', message: 'Unknown format' });
    }
    const key = format as CampaignFormat;
    const before = await this.prisma.priceItem.findUnique({ where: { format: key } });
    const data = {
      unit: dto.unit,
      unitPriceUzs: dto.unitPriceUzs,
      minQuantity: dto.minQuantity,
      active: dto.active ?? true,
      updatedBy: admin.id,
    };
    await this.prisma.priceItem.upsert({
      where: { format: key },
      create: { format: key, ...data },
      update: data,
    });
    await this.audit.record(req, {
      action: 'price.set',
      targetType: 'price_item',
      targetId: format,
      before: before
        ? { unit: before.unit, unitPriceUzs: before.unitPriceUzs, minQuantity: before.minQuantity }
        : null,
      after: dto,
    });
    return { ok: true };
  }

  // ------------------------------------------------------------------ campaigns

  @Get('campaigns')
  @Permissions('campaigns.read')
  campaignList(@Query() q: CampaignListDto) {
    return this.prisma.campaign.findMany({
      where: { status: q.status, sponsorId: q.sponsorId },
      include: { sponsor: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  @Get('campaigns/:id')
  @Permissions('campaigns.read')
  async campaign(@Param('id', ParseUUIDPipe) id: string) {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id },
      include: {
        sponsor: { select: { id: true, name: true } },
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!campaign)
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Not found' });
    return campaign;
  }

  @Get('campaigns/:id/gate-report')
  @Permissions('campaigns.read')
  gateReport(@Param('id', ParseUUIDPipe) id: string) {
    return this.gate.report(id);
  }

  /** Web ad network views per placement for the network group vs the control group (Q13). */
  @Get('ad-network/stats')
  @Permissions('campaigns.read')
  adNetworkStats() {
    return this.ads.networkReport();
  }

  @Get('campaigns/:id/ad-report')
  @Permissions('campaigns.read')
  adReport(@Param('id', ParseUUIDPipe) id: string) {
    return this.ads.report(id);
  }

  @Post('campaigns/:id/decide')
  @HttpCode(200)
  @Permissions('campaigns.write')
  @RequireReauth()
  async decideCampaign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CampaignDecisionDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const before = await this.prisma.campaign.findUnique({ where: { id } });
    if (!before) throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Not found' });
    if (dto.decision !== 'approve' && !dto.note) {
      throw new BadRequestException({ code: 'NOTE_REQUIRED', message: 'Explain the decision' });
    }
    const updated = await this.campaigns.transition(
      id,
      dto.decision,
      { type: 'admin', id: admin.id },
      {
        note: dto.note,
        data: {
          decidedAt: new Date(),
          decidedBy: admin.id,
          reviewNote: dto.note ?? null,
          ...(dto.decision === 'approve' && dto.priceUzs !== undefined
            ? { priceUzs: dto.priceUzs }
            : {}),
        },
      },
    );
    await this.audit.record(req, {
      action: `campaign.${dto.decision}`,
      targetType: 'campaign',
      targetId: id,
      before: { status: before.status, priceUzs: before.priceUzs },
      after: { status: updated.status, priceUzs: updated.priceUzs, note: dto.note },
    });
    return { status: updated.status };
  }

  @Post('campaigns/:id/pause')
  @HttpCode(200)
  @Permissions('campaigns.write')
  async pause(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const updated = await this.campaigns.transition(id, 'pause', { type: 'admin', id: admin.id });
    await this.audit.record(req, {
      action: 'campaign.pause',
      targetType: 'campaign',
      targetId: id,
      after: { status: updated.status },
    });
    return { status: updated.status };
  }

  @Post('campaigns/:id/resume')
  @HttpCode(200)
  @Permissions('campaigns.write')
  async resume(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const updated = await this.campaigns.transition(id, 'resume', { type: 'admin', id: admin.id });
    await this.audit.record(req, {
      action: 'campaign.resume',
      targetType: 'campaign',
      targetId: id,
      after: { status: updated.status },
    });
    return { status: updated.status };
  }

  /** The invoice is paid or the prepayment condition is met: the campaign may now start (TZ 5.3 step 6). */
  @Post('campaigns/:id/mark-paid')
  @HttpCode(200)
  @Permissions('campaigns.write')
  @RequireReauth()
  async markPaid(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const before = await this.prisma.campaign.findUnique({ where: { id } });
    if (!before) throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Not found' });
    if (!['approved', 'active', 'paused'].includes(before.status)) {
      throw new ConflictException({
        code: 'CAMPAIGN_STATE',
        message: 'Approve the campaign first',
      });
    }
    if (before.paidAt) return { paidAt: before.paidAt };
    const paidAt = new Date();
    await this.prisma.$transaction([
      this.prisma.campaign.update({ where: { id }, data: { paidAt } }),
      this.prisma.campaignEvent.create({
        data: { campaignId: id, actorType: 'admin', actorId: admin.id, action: 'paid' },
      }),
    ]);
    await this.audit.record(req, {
      action: 'campaign.paid',
      targetType: 'campaign',
      targetId: id,
      before: { paidAt: null },
      after: { paidAt, priceUzs: before.priceUzs },
    });
    return { paidAt };
  }

  private async requireSponsor(id: string) {
    const sponsor = await this.prisma.sponsor.findUnique({ where: { id } });
    if (!sponsor) throw new NotFoundException({ code: 'SPONSOR_NOT_FOUND', message: 'Not found' });
    return sponsor;
  }
}
