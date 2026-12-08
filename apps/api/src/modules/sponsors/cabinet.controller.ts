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
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, Max, Min } from 'class-validator';
import { type CampaignFormat } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminGuard, CurrentAdmin, Permissions } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { PrizesService } from '../prizes/prizes.service';
import { FinanceService } from '../finance/finance.service';
import { AdsService } from '../ads/ads.service';
import { GateService } from '../gate/gate.service';
import { CabinetService } from './cabinet.service';
import { CampaignDto, CampaignPatchDto, FORMATS } from './dto';

class QuoteQueryDto {
  @IsIn(FORMATS) format!: CampaignFormat;
  @Type(() => Number) @IsInt() @Min(1) @Max(2_000_000_000) quantity!: number;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
}

/** Sponsor cabinet (TZ 5.3, 8.3): a sponsor sees only its own campaigns and aggregates. */
@ApiTags('cabinet')
@UseGuards(AdminGuard)
@Controller('cabinet')
export class CabinetController {
  constructor(
    private readonly cabinet: CabinetService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly gate: GateService,
    private readonly ads: AdsService,
    private readonly finance: FinanceService,
    private readonly prizes: PrizesService,
  ) {}

  @Get('me')
  @Permissions('cabinet.read')
  async me(@CurrentAdmin() admin: AdminPrincipal) {
    const sponsor = await this.prisma.sponsor.findUniqueOrThrow({
      where: { id: this.cabinet.sponsorIdOf(admin) },
      select: {
        id: true,
        name: true,
        logoUrl: true,
        website: true,
        status: true,
        contractUntil: true,
        paymentTerms: true,
      },
    });
    return sponsor;
  }

  @Get('summary')
  @Permissions('cabinet.read')
  summary(@CurrentAdmin() admin: AdminPrincipal) {
    return this.cabinet.summary(admin);
  }

  @Get('price-list')
  @Permissions('cabinet.read')
  async prices(@CurrentAdmin() admin: AdminPrincipal) {
    this.cabinet.sponsorIdOf(admin);
    return this.prisma.priceItem.findMany({
      where: { active: true, format: { not: 'web_network' } },
      select: { format: true, unit: true, unitPriceUzs: true, minQuantity: true },
      orderBy: { format: 'asc' },
    });
  }

  @Get('quote')
  @Permissions('cabinet.read')
  async quote(@Query() q: QuoteQueryDto, @CurrentAdmin() admin: AdminPrincipal) {
    this.cabinet.sponsorIdOf(admin);
    const result = await this.cabinet.quoteFor(
      q.format,
      q.quantity,
      new Date(q.startsAt),
      new Date(q.endsAt),
    );
    return { priceUzs: result.priceUzs, quantity: result.quantity, unit: result.unit };
  }

  @Get('campaigns')
  @Permissions('cabinet.read')
  list(@CurrentAdmin() admin: AdminPrincipal) {
    return this.prisma.campaign.findMany({
      where: { sponsorId: this.cabinet.sponsorIdOf(admin) },
      select: {
        id: true,
        format: true,
        name: true,
        status: true,
        quantity: true,
        unit: true,
        priceUzs: true,
        startsAt: true,
        endsAt: true,
        reviewNote: true,
        paidAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  @Get('campaigns/:id')
  @Permissions('cabinet.read')
  one(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminPrincipal) {
    return this.cabinet.get(admin, id);
  }

  /** Channel gate report: passed, stayed after 24 h and 7 days, net subscribers (TZ 5.1). */
  @Get('campaigns/:id/gate-report')
  @Permissions('cabinet.read')
  async gateReport(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminPrincipal) {
    await this.cabinet.get(admin, id); // 404 unless it is this sponsor's campaign
    return this.gate.report(id);
  }

  /** Ad slot report: impressions, clicks, CTR and a daily series — aggregates only. */
  /** The sponsor's own invoices with balances (TZ 8.3). */
  @Get('invoices')
  @Permissions('cabinet.read')
  async invoices(@CurrentAdmin() admin: AdminPrincipal) {
    const items = await this.finance.list({ sponsorId: this.cabinet.sponsorIdOf(admin) });
    return { items };
  }

  /** The sponsor's prizes with stock and use counts, aggregates only (TZ 6.7 step 6). */
  @Get('prizes')
  @Permissions('cabinet.read')
  async myPrizes(@CurrentAdmin() admin: AdminPrincipal) {
    return { items: await this.prizes.sponsorStats(this.cabinet.sponsorIdOf(admin)) };
  }

  @Get('campaigns/:id/ad-report')
  @Permissions('cabinet.read')
  async adReport(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AdminPrincipal) {
    await this.cabinet.get(admin, id);
    return this.ads.report(id);
  }

  @Post('campaigns')
  @HttpCode(201)
  @Permissions('cabinet.orders')
  async create(
    @Body() dto: CampaignDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const created = await this.cabinet.create(admin, dto);
    await this.audit.record(req, {
      action: 'campaign.create',
      targetType: 'campaign',
      targetId: created.id,
      after: { format: created.format, priceUzs: created.priceUzs },
    });
    return created;
  }

  @Put('campaigns/:id')
  @Permissions('cabinet.orders')
  async patch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CampaignPatchDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const updated = await this.cabinet.patch(admin, id, dto);
    await this.audit.record(req, {
      action: 'campaign.update',
      targetType: 'campaign',
      targetId: id,
      after: { priceUzs: updated.priceUzs },
    });
    return updated;
  }

  @Post('campaigns/:id/submit')
  @HttpCode(200)
  @Permissions('cabinet.orders')
  async submit(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const submitted = await this.cabinet.submit(admin, id);
    await this.audit.record(req, {
      action: 'campaign.submit',
      targetType: 'campaign',
      targetId: id,
      after: { priceUzs: submitted.priceUzs },
    });
    return submitted;
  }
}
