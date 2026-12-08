import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsObject, Matches } from 'class-validator';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { normalizeCode, ROOM_GAMES } from './room-rules';
import { RoomsService } from './rooms.service';

class CreateRoomDto {
  @IsIn(ROOM_GAMES) game!: string;
  @IsObject() params!: Record<string, unknown>;
}
class CodeParam {
  @Matches(/^[A-Za-z2-9]{6}$/) code!: string;
}

/** DAVRA live rooms (TZ 4.6). Looking at a room by code needs no login; everything else does. */
@ApiTags('rooms')
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'room.create', limit: 20, windowSec: 3600, by: 'user' })
  create(@Body() dto: CreateRoomDto, @CurrentUser() user: AuthUser) {
    return this.rooms.create(user.id, dto.game, dto.params);
  }

  @Get(':code')
  @UseGuards(OptionalAuthGuard)
  get(@Param() p: CodeParam, @ViewerUser() viewer?: AuthUser) {
    return this.rooms.get(normalizeCode(p.code), viewer?.id);
  }

  @Post(':code/join')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'room.join', limit: 60, windowSec: 3600, by: 'user' })
  join(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.rooms.join(user.id, normalizeCode(p.code));
  }

  @Post(':code/leave')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  leave(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.rooms.leave(user.id, normalizeCode(p.code));
  }

  @Post(':code/start')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  start(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.rooms.start(user.id, normalizeCode(p.code));
  }

  @Post(':code/play')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'room.play', limit: 60, windowSec: 3600, by: 'user' })
  play(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.rooms.play(user.id, normalizeCode(p.code));
  }
}
