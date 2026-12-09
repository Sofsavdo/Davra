import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { AdminGuard, CurrentAdmin, Permissions, RequireReauth } from '../admin/admin.guard';
import { type AdminPrincipal, type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PrizeAwardService } from './prize-award.service';

class ListDto {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected']) status?:
    'pending' | 'approved' | 'rejected';
}

class DecisionDto {
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

const DAY = 86_400_000;

/** Winners held for staff approval: high-value prizes and new Telegram accounts (TZ 7.5, Q71). */
@ApiTags('admin-prizes')
@UseGuards(AdminGuard)
@Controller('admin/prize-reviews')
export class PrizeReviewsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly awards: PrizeAwardService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @Permissions('prizes.review')
  async list(@Query() q: ListDto) {
    const rows = await this.prisma.prizeReview.findMany({
      where: { status: q.status ?? 'pending' },
      include: {
        prize: { select: { name: true, sponsor: { select: { name: true } } } },
        user: {
          select: {
            publicId: true,
            displayName: true,
            regionCode: true,
            createdAt: true,
            isTelegramVerified: true,
            telegramIdentity: { select: { telegramId: true } },
            id: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    const invited = await this.prisma.user.groupBy({
      by: ['signupRefUserId'],
      where: { signupRefUserId: { in: rows.map((r) => r.user.id) } },
      _count: { _all: true },
    });
    const invitedBy = new Map(invited.map((i) => [i.signupRefUserId, i._count._all]));
    return {
      items: rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        source: r.source,
        status: r.status,
        note: r.note,
        createdAt: r.createdAt,
        decidedAt: r.decidedAt,
        prize: r.prize.name,
        sponsor: r.prize.sponsor.name,
        user: {
          publicId: r.user.publicId,
          displayName: r.user.displayName,
          regionCode: r.user.regionCode,
          accountAgeDays: Math.floor((Date.now() - r.user.createdAt.getTime()) / DAY),
          telegramId: r.user.telegramIdentity?.telegramId.toString() ?? null,
          invitedFriends: invitedBy.get(r.user.id) ?? 0,
        },
      })),
    };
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Permissions('prizes.review')
  @RequireReauth()
  async approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecisionDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const given = await this.awards.approve(id, admin.id, dto.note);
    await this.audit.record(req, {
      action: 'prize.review.approve',
      targetType: 'prize_review',
      targetId: id,
      after: { voucherId: given.voucherId },
    });
    return { ok: true, voucherId: given.voucherId };
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Permissions('prizes.review')
  @RequireReauth()
  async reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecisionDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    await this.awards.reject(id, admin.id, dto.note);
    await this.audit.record(req, {
      action: 'prize.review.reject',
      targetType: 'prize_review',
      targetId: id,
    });
    return { ok: true };
  }
}
