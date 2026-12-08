import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OptionalAuthGuard, ViewerUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { RegionsService } from './regions.service';

/** The regions contest ranking (TZ 2.1): public, a signed-in viewer also gets their own region. */
@ApiTags('regions')
@ApiBearerAuth()
@Controller('regions')
export class RegionsController {
  constructor(private readonly regions: RegionsService) {}

  @Get()
  @UseGuards(OptionalAuthGuard)
  get(@ViewerUser() viewer?: AuthUser) {
    return this.regions.view(viewer?.id);
  }
}
