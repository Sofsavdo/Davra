import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { DAILY_GAMES } from './daily-rules';
import { DailyService } from './daily.service';

class LangQuery {
  @IsString() @Length(2, 2) lang!: string;
}
class PlayParam {
  @IsIn(DAILY_GAMES) game!: string;
}

/** The daily challenge (TZ 2.3, 7.2 `GET /daily`). */
@ApiTags('daily')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('daily')
export class DailyController {
  constructor(private readonly daily: DailyService) {}

  @Get()
  today(@Query() q: LangQuery, @CurrentUser() user: AuthUser) {
    return this.daily.today(user.id, q.lang);
  }

  @Post(':game/play')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'daily.play', limit: 30, windowSec: 3600, by: 'user' })
  play(@Param() p: PlayParam, @Body() body: LangQuery, @CurrentUser() user: AuthUser) {
    return this.daily.play(user.id, p.game, body.lang);
  }
}
