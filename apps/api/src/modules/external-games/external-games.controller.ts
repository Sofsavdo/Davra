import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { ExternalGamesService } from './external-games.service';

class CodeParam {
  @Matches(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/) code!: string;
}
class SessionParam {
  @IsUUID() id!: string;
}
class CallbackDto {
  @IsUUID() sessionId!: string;
  @IsInt() @Min(0) @Max(100_000_000) score!: number;
  /** Base64 Ed25519 signature over `davra:<code>:<sessionId>:<score>`. */
  @IsString() @MaxLength(200) signature!: string;
}

/** Provider games (TZ 4.8): public catalogue, launch, and the provider's signed callback. */
@ApiTags('external-games')
@Controller('external-games')
export class ExternalGamesController {
  constructor(private readonly games: ExternalGamesService) {}

  @Get()
  catalogue(@Query('lang') lang?: string) {
    return this.games.catalogue(lang ?? 'uz');
  }

  @Post(':code/sessions')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'external.start', limit: 60, windowSec: 600, by: 'user' })
  start(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.games.start(user.id, p.code);
  }

  @Get('sessions/:id')
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  status(@Param() p: SessionParam, @CurrentUser() user: AuthUser) {
    return this.games.sessionStatus(user.id, p.id);
  }

  /** Called by the provider's server, never by a browser. */
  @Post(':code/callback')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'external.callback', limit: 600, windowSec: 60, by: 'ip' })
  callback(@Param() p: CodeParam, @Body() dto: CallbackDto) {
    return this.games.callback(p.code, dto.sessionId, dto.score, dto.signature);
  }
}
