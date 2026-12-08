import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { StatsService } from './stats.service';

class RecentPlayerDto {
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'date-time' }) at!: string;
}

class PublicStatsDto {
  @ApiProperty() players!: number;
  @ApiProperty() fromInstagram!: number;
  @ApiProperty({ type: [RecentPlayerDto] }) recent!: RecentPlayerDto[];
}

@ApiTags('stats')
@UseGuards(RateLimitGuard)
@Controller('stats')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('public')
  @RateLimit({ name: 'stats.public', limit: 120, windowSec: 60, by: 'ip' })
  @ApiOkResponse({ type: PublicStatsDto, description: 'Home-page social proof counters (TZ 2.2)' })
  publicStats(): Promise<PublicStatsDto> {
    return this.stats.publicStats();
  }
}
