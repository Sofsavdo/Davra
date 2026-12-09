import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsDefined, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { GameEngineService } from './game-engine.service';
import { XpService } from './xp.service';
import { SettingsService } from '../settings/settings.service';

export class GameStatusDto {
  /** Game codes staff switched off in the admin panel (Content → Games); the app hides their tiles. */
  @ApiProperty({ type: [String], example: ['live_room'] })
  disabled!: string[];
}

/** Which games are on, for the app's menus (TZ 8.2.3). Public: a visitor sees the same menu. */
@ApiTags('games')
@Controller('games')
export class GameStatusController {
  constructor(private readonly settings: SettingsService) {}

  @Get('status')
  @Header('Cache-Control', 'public, max-age=30')
  @ApiOkResponse({ type: GameStatusDto })
  async status(): Promise<GameStatusDto> {
    const games = await this.settings.games();
    return { disabled: games.filter((g) => !g.enabled).map((g) => g.code) };
  }
}

class StartDto {
  @IsOptional() @IsObject() params?: Record<string, unknown>;
}

class CompleteDto {
  @IsString() @MaxLength(400) token!: string;
  /** Shape is the game's business; the engine only passes it on. */
  @IsDefined() submission!: unknown;
}

/** Play flow shared by every game (TZ 4.8). Scores and XP are computed here, never by the client. */
@ApiTags('games')
@ApiBearerAuth()
@UseGuards(AuthGuard, RateLimitGuard)
@Controller()
export class GamesController {
  constructor(
    private readonly engine: GameEngineService,
    private readonly xp: XpService,
  ) {}

  @Post('games/:code/sessions')
  @HttpCode(201)
  @RateLimit({ name: 'game.start', limit: 60, windowSec: 600, by: 'user' })
  start(@Param('code') code: string, @Body() dto: StartDto, @CurrentUser() user: AuthUser) {
    return this.engine.start(user.id, code, dto.params ?? {});
  }

  @Post('games/sessions/:id/complete')
  @HttpCode(200)
  @RateLimit({ name: 'game.complete', limit: 120, windowSec: 600, by: 'user' })
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.engine.complete(user.id, id, dto.token, dto.submission);
  }

  @Get('me/xp')
  myXp(@CurrentUser() user: AuthUser) {
    return this.xp.summary(user.id);
  }
}
