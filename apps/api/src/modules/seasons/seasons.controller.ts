import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { SeasonsService } from './seasons.service';

class CodeParam {
  @Matches(/^[a-z0-9_]{3,64}$/) code!: string;
}

/** The seasonal calendar is public; a recap is the person's own. */
@ApiTags('seasons')
@Controller('seasons')
export class SeasonsController {
  constructor(private readonly seasons: SeasonsService) {}

  @Get('current')
  async current() {
    return { season: await this.seasons.current() };
  }

  @Get('calendar')
  async calendar() {
    return { seasons: await this.seasons.calendar() };
  }

  @Get(':code/recap')
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  recap(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.seasons.recap(user.id, p.code);
  }
}
