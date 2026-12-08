import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { toCsv } from '../admin/csv';
import { FinanceService } from './finance.service';

class IssueDto {
  @IsUUID() campaignId!: string;
  @IsOptional() @IsDateString() dueAt?: string;
}

class PaymentDto {
  @IsInt() @Min(1) @Max(2_000_000_000) amountUzs!: number;
  @IsIn(['bank_transfer', 'cash', 'other']) method!: 'bank_transfer' | 'cash' | 'other';
  @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @IsOptional() @IsDateString() receivedAt?: string;
  @IsOptional() @IsString() @MaxLength(64) idempotencyKey?: string;
}

class ListDto {
  @IsOptional() @IsIn(['issued', 'paid', 'cancelled']) status?: string;
  @IsOptional() @Type(() => String) @IsUUID() sponsorId?: string;
}

class ExportDto {
  @IsIn(['invoices', 'payments']) kind!: 'invoices' | 'payments';
}

/** Finance (TZ 8.2.10): invoices, manual payments, debt, revenue and CSV export. */
@ApiTags('admin-finance')
@UseGuards(AdminGuard)
@Controller('admin/finance')
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly audit: AuditService,
  ) {}

  @Get('invoices')
  @Permissions('finance.read')
  async invoices(@Query() q: ListDto) {
    return { items: await this.finance.list(q) };
  }

  @Post('invoices')
  @Permissions('finance.write')
  async issue(
    @Body() dto: IssueDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const invoice = await this.finance.issue(
      dto.campaignId,
      admin.id,
      dto.dueAt ? new Date(dto.dueAt) : undefined,
    );
    await this.audit.record(req, {
      action: 'invoice.issue',
      targetType: 'invoice',
      targetId: invoice.id,
      after: { number: invoice.number, amountUzs: invoice.amountUzs, campaignId: dto.campaignId },
    });
    return { id: invoice.id, number: invoice.number };
  }

  @Post('invoices/:id/cancel')
  @HttpCode(200)
  @Permissions('finance.write')
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    await this.finance.cancel(id);
    await this.audit.record(req, { action: 'invoice.cancel', targetType: 'invoice', targetId: id });
    return { ok: true };
  }

  /** Receiving money is a critical action: it needs the second confirmation and is audited. */
  @Post('invoices/:id/payments')
  @HttpCode(200)
  @Permissions('finance.write')
  @RequireReauth()
  async pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaymentDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const result = await this.finance.recordPayment(
      id,
      {
        amountUzs: dto.amountUzs,
        method: dto.method,
        reference: dto.reference,
        receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : undefined,
        idempotencyKey: dto.idempotencyKey,
      },
      admin.id,
    );
    await this.audit.record(req, {
      action: 'payment.record',
      targetType: 'invoice',
      targetId: id,
      after: { amountUzs: dto.amountUzs, method: dto.method, reference: dto.reference ?? null },
    });
    return result;
  }

  @Get('summary')
  @Permissions('finance.read')
  summary() {
    return this.finance.summary();
  }

  @Get('revenue')
  @Permissions('finance.read')
  async revenue() {
    return { items: await this.finance.revenueByCampaign() };
  }

  @Get('export.csv')
  @Permissions('finance.read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="finance.csv"')
  async export(@Query() q: ExportDto): Promise<string> {
    if (q.kind === 'payments') {
      const rows = await this.finance.payments();
      return toCsv([
        ['invoice', 'sponsor', 'amount_uzs', 'method', 'reference', 'received_at'],
        ...rows.map((p) => [
          p.invoice.number,
          p.invoice.sponsor.name,
          p.amountUzs,
          p.method,
          p.reference,
          p.receivedAt.toISOString(),
        ]),
      ]);
    }
    const rows = await this.finance.list();
    return toCsv([
      [
        'number',
        'sponsor',
        'campaign',
        'amount_uzs',
        'paid_uzs',
        'balance_uzs',
        'status',
        'overdue',
        'issued_at',
        'due_at',
      ],
      ...rows.map((i) => [
        i.number,
        i.sponsorName,
        i.campaignName,
        i.amountUzs,
        i.paidUzs,
        i.balanceUzs,
        i.status,
        i.overdue ? 'yes' : 'no',
        i.issuedAt.toISOString(),
        i.dueAt.toISOString(),
      ]),
    ]);
  }
}
