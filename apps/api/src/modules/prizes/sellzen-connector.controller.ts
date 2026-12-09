import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { SellzenConnectorService, TIERS, type SellzenTier } from './sellzen-connector.service';

class ConnectDto {
  @IsIn(TIERS) tier!: SellzenTier;
  /** Order a new batch when the stock falls below this (0 = never automatically). */
  @IsInt() @Min(0) @Max(100_000) minStock!: number;
  @IsInt() @Min(1) @Max(500) batchSize!: number;
}

class OrderDto {
  @IsInt() @Min(1) @Max(500) count!: number;
}

/** Admin: connect a prize to Sellzen and order codes from it (TZ 6.2). */
@ApiTags('admin-prizes')
@UseGuards(AdminGuard)
@Controller('admin/prizes/:id/sellzen')
export class SellzenConnectorController {
  constructor(
    private readonly connector: SellzenConnectorService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permissions('prizes.read')
  status(@Param('id', ParseUUIDPipe) id: string) {
    return this.connector.status(id);
  }

  @Put()
  @Permissions('prizes.write')
  @RequireReauth()
  async connect(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConnectDto,
    @Req() req: AdminRequest,
  ) {
    await this.connector.configure(id, dto);
    await this.audit.record(req, {
      action: 'prize.sellzen.connect',
      targetType: 'prize',
      targetId: id,
      after: dto,
    });
    return { ok: true };
  }

  /** Orders codes from Sellzen now. Needs the 2FA code, like any voucher import. */
  @Post('replenish')
  @HttpCode(200)
  @Permissions('vouchers.import')
  @RequireReauth()
  async replenish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OrderDto,
    @Req() req: AdminRequest,
    @CurrentAdmin() admin: AdminPrincipal,
  ) {
    const result = await this.connector.replenish(id, dto.count, admin.id);
    await this.audit.record(req, {
      action: 'prize.sellzen.order',
      targetType: 'prize',
      targetId: id,
      after: { count: dto.count, imported: result.imported },
    });
    return result;
  }
}
