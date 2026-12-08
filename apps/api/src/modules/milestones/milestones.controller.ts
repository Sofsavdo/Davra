import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { MilestonesService } from './milestones.service';

class IdParam {
  @Matches(/^[0-9A-Za-z]{10}$/) id!: string;
}

@ApiTags('milestones')
@Controller('milestones')
export class MilestonesController {
  constructor(private readonly milestones: MilestonesService) {}

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  mine(@CurrentUser() user: AuthUser) {
    return this.milestones.mine(user.id);
  }

  /** Public so the card page and image can be shared. */
  @Get(':id')
  get(@Param() p: IdParam) {
    return this.milestones.get(p.id);
  }
}
