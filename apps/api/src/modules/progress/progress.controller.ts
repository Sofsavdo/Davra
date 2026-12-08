import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { XpService } from '../game-engine/xp.service';
import { LeaguesService } from '../leagues/leagues.service';
import { StreaksService } from '../streaks/streaks.service';

/** One screen of retention state: level and XP, streak, weekly league (TZ 2.3, profile in 3.x). */
@ApiTags('progress')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('progress')
export class ProgressController {
  constructor(
    private readonly xp: XpService,
    private readonly streaks: StreaksService,
    private readonly leagues: LeaguesService,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    const [xp, streak, league] = await Promise.all([
      this.xp.summary(user.id),
      this.streaks.view(user.id),
      this.leagues.view(user.id),
    ]);
    return { xp, streak, league };
  }
}
