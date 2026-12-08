import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { PrismaService } from '../../prisma/prisma.service';
import { VoucherAssignmentService } from './voucher-assignment.service';

/** A user's own prizes. The code is returned only by `reveal`, and only to the owner (TZ 6.3). */
@ApiTags('prizes')
@ApiBearerAuth()
@UseGuards(AuthGuard, RateLimitGuard)
@Controller('me/prizes')
export class MyPrizesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: VoucherAssignmentService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.voucher.findMany({
      where: { userId: user.id },
      include: {
        prize: { select: { name: true, kind: true, sponsor: { select: { name: true } } } },
      },
      orderBy: { assignedAt: 'desc' },
      take: 100,
    });
    return {
      items: rows.map((v) => ({
        id: v.id,
        prize: v.prize.name,
        kind: v.prize.kind,
        sponsor: v.prize.sponsor.name,
        status: v.status,
        assignedAt: v.assignedAt,
        expiresAt: v.expiresAt,
        claimBy: v.status === 'assigned' ? v.claimBy : null,
      })),
    };
  }

  @Post(':id/reveal')
  @HttpCode(200)
  @RateLimit({ name: 'prize.reveal', limit: 30, windowSec: 600, by: 'user' })
  reveal(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.assignment.reveal(id, user.id);
  }
}
