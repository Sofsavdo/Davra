import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsObject, IsOptional, IsUUID, Matches } from 'class-validator';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { DUEL_GAMES, DuelsService } from './duels.service';

class CreateDuelDto {
  @IsIn(DUEL_GAMES) game!: string;
  /** The game's own start parameters (category and language, mode, ...). */
  @IsObject() params!: Record<string, unknown>;
}

class FromSessionDto {
  @IsUUID() sessionId!: string;
  /** The start settings of the finished round (category, language, ...): the friend plays the same. */
  @IsOptional() @IsObject() params?: Record<string, unknown>;
}

const ID = /^[A-Za-z0-9]{10}$/;
class DuelParam {
  @Matches(ID) id!: string;
}

/** Asynchronous duels with a rematch (TZ 2.1, 4.4). A visitor may look at a duel before signing in. */
@ApiTags('duels')
@Controller('duels')
export class DuelsController {
  constructor(private readonly duels: DuelsService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'duel.create', limit: 30, windowSec: 3600, by: 'user' })
  create(@Body() dto: CreateDuelDto, @CurrentUser() user: AuthUser) {
    return this.duels.create(user.id, dto.game, dto.params);
  }

  /** A duel from a test the caller just finished (IQ): no second sitting. */
  @Post('from-session')
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'duel.create', limit: 30, windowSec: 3600, by: 'user' })
  fromSession(@Body() dto: FromSessionDto, @CurrentUser() user: AuthUser) {
    return this.duels.createFromSession(user.id, dto.sessionId, dto.params ?? {});
  }

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  mine(@CurrentUser() user: AuthUser) {
    return this.duels.mine(user.id);
  }

  @Get(':id')
  @UseGuards(OptionalAuthGuard)
  get(@Param() p: DuelParam, @ViewerUser() viewer?: AuthUser) {
    return this.duels.get(p.id, viewer?.id);
  }

  @Post(':id/play')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'duel.play', limit: 60, windowSec: 3600, by: 'user' })
  play(@Param() p: DuelParam, @CurrentUser() user: AuthUser) {
    return this.duels.play(user.id, p.id);
  }

  @Post(':id/rematch')
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'duel.rematch', limit: 30, windowSec: 3600, by: 'user' })
  rematch(@Param() p: DuelParam, @CurrentUser() user: AuthUser) {
    return this.duels.rematch(user.id, p.id);
  }
}
