import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { ConsentDto, MeDto, UpdateMeDto } from './users.dto';
import { UsersService } from './users.service';

@ApiTags('profile')
@ApiBearerAuth()
@UseGuards(AuthGuard, RateLimitGuard)
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOkResponse({ type: MeDto })
  getMe(@CurrentUser() user: AuthUser): Promise<MeDto> {
    return this.users.getMe(user.id);
  }

  @Patch()
  @RateLimit({ name: 'me.update', limit: 30, windowSec: 3600, by: 'user' })
  @ApiOkResponse({ type: MeDto })
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto): Promise<MeDto> {
    return this.users.updateMe(user.id, dto);
  }

  @Post('consents')
  @HttpCode(204)
  @ApiNoContentResponse()
  async addConsent(@CurrentUser() user: AuthUser, @Body() dto: ConsentDto): Promise<void> {
    await this.users.addConsent(user.id, dto);
  }

  @Post('delete-request')
  @HttpCode(204)
  @ApiNoContentResponse({
    description: 'Personal data is erased 30 days after the request (TZ 3.4)',
  })
  async requestDeletion(@CurrentUser() user: AuthUser): Promise<void> {
    await this.users.requestDeletion(user.id);
  }
}
