import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { PrismaService } from '../../prisma/prisma.service';
import { SponsorProfileDto } from './dto';

/** The public web form (TZ 5.3 step 1): creates a pending sponsor that an admin reviews. No cabinet yet. */
@ApiTags('sponsors')
@Controller('sponsor-applications')
export class SponsorApplicationController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @HttpCode(201)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'sponsor.apply', limit: 5, windowSec: 3600, by: 'ip' })
  async apply(@Body() dto: SponsorProfileDto) {
    await this.prisma.sponsor.create({
      data: {
        ...dto,
        contractUntil: undefined,
        bankDetails: undefined,
        paymentTerms: undefined,
        status: 'pending',
      },
    });
    return { ok: true };
  }
}
