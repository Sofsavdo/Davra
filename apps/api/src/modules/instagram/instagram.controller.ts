import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { InstagramService } from './instagram.service';

@ApiTags('instagram')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('instagram-offer')
export class InstagramController {
  constructor(private readonly instagram: InstagramService) {}

  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.instagram.status(user.id);
  }

  @Post('click')
  @HttpCode(200)
  click(@CurrentUser() user: AuthUser) {
    return this.instagram.click(user.id);
  }
}
