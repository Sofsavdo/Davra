import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { CARD_NAME_MAX, CARD_WISH_MAX } from './card-rules';
import { CardsService } from './cards.service';

class KindQuery {
  @ApiPropertyOptional({ enum: ['greeting', 'result', 'recap'] })
  @IsOptional()
  @IsIn(['greeting', 'result', 'recap'])
  kind?: string;
}

class CreateCardDto {
  @IsString() @MaxLength(48) templateCode!: string;
  @IsOptional() @IsString() @MaxLength(CARD_NAME_MAX * 2) name?: string;
  @IsOptional() @IsString() @MaxLength(CARD_WISH_MAX * 2) wish?: string;
  @IsOptional() @IsUUID() sessionId?: string;
  @IsOptional() @Matches(/^[a-z0-9_]{3,64}$/) seasonCode?: string;
}

class CodeParam {
  @Matches(/^[a-z0-9_]{1,48}$/) code!: string;
}
class IdParam {
  @Matches(/^[0-9A-Za-z]{10}$/) id!: string;
}

/** Card constructor (TZ 4.3). Looking at a card needs no login; making one is own content. */
@ApiTags('cards')
@Controller('cards')
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Get('templates')
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  templates(@Query() q: KindQuery, @CurrentUser() user: AuthUser) {
    return this.cards.templates(user.id, q.kind);
  }

  @Post('templates/:code/visit')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'card.visit', limit: 60, windowSec: 3600, by: 'user' })
  visit(@Param() p: CodeParam, @CurrentUser() user: AuthUser) {
    return this.cards.visitSponsor(user.id, p.code);
  }

  @Post()
  @ApiBearerAuth()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'card.create', limit: 30, windowSec: 3600, by: 'user' })
  create(@Body() dto: CreateCardDto, @CurrentUser() user: AuthUser) {
    return this.cards.create(user.id, dto);
  }

  @Get('mine')
  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  mine(@CurrentUser() user: AuthUser) {
    return this.cards.mine(user.id);
  }

  @Get(':id')
  get(@Param() p: IdParam) {
    return this.cards.getPublic(p.id);
  }
}
