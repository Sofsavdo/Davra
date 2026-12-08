import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { GroupChallengesService } from './group-challenges.service';

class IdParam {
  @Matches(/^[A-Za-z0-9]{10}$/) id!: string;
}

/** Group challenge page and play (TZ 4.5). Looking needs no login; playing is a game play. */
@ApiTags('group-challenges')
@Controller('group-challenges')
export class GroupChallengesController {
  constructor(private readonly challenges: GroupChallengesService) {}

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  get(@Param() p: IdParam, @ViewerUser() viewer?: AuthUser) {
    return this.challenges.get(p.id, viewer?.id);
  }

  @Post(':id/play')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'group-challenge.play', limit: 60, windowSec: 3600, by: 'user' })
  play(@Param() p: IdParam, @CurrentUser() user: AuthUser) {
    return this.challenges.play(user.id, p.id);
  }
}
