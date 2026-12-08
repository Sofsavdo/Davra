import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { PredictionsService } from './predictions.service';

class IdParam {
  @Matches(/^[A-Za-z0-9]{10}$/) id!: string;
}
class PickDto {
  @IsUUID() optionId!: string;
}

/** TAXMIN pages (TZ 4.7). Looking needs no login; a pick is one tap. */
@ApiTags('predictions')
@Controller('predictions')
export class PredictionsController {
  constructor(private readonly predictions: PredictionsService) {}

  @Get()
  @UseGuards(OptionalAuthGuard)
  list(@Query('lang') lang: string | undefined, @ViewerUser() viewer?: AuthUser) {
    return this.predictions.list(viewer?.id, lang ?? 'uz');
  }

  @Post(':id/pick')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'prediction.pick', limit: 60, windowSec: 3600, by: 'user' })
  pick(@Param() p: IdParam, @Body() dto: PickDto, @CurrentUser() user: AuthUser) {
    return this.predictions.pick(user.id, p.id, dto.optionId);
  }
}
