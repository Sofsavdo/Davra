import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { GateService } from './gate.service';

class CheckDto {
  @IsUUID() campaignId!: string;
}

/** Channel gate for Telegram users before they create their own content (TZ 5.1). */
@ApiTags('gate')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('gate')
export class GateController {
  constructor(private readonly gate: GateService) {}

  @Get('status')
  status(@CurrentUser() user: AuthUser) {
    return this.gate.status(user.id);
  }

  @Post('check')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'gate.check', limit: 30, windowSec: 600, by: 'user' })
  async check(@CurrentUser() user: AuthUser, @Body() dto: CheckDto) {
    const result = await this.gate.check(user.id, dto.campaignId);
    return { passed: result.passed };
  }
}
