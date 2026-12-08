import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { ChannelPostsService } from './channel-posts.service';

class CreatePostDto {
  @ApiProperty({ example: '@my_channel' })
  @IsString()
  @MinLength(5)
  @MaxLength(80)
  channel!: string;
  @ApiProperty() @Matches(/^[0-9A-Za-z]{10}$/) quizPublicId!: string;
}
class IdParam {
  @IsUUID() id!: string;
}

/** "Post to my channel" (TZ 2.1): own content, so it needs a session and a Telegram identity. */
@ApiTags('channel-posts')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('channel-posts')
export class ChannelPostsController {
  constructor(private readonly posts: ChannelPostsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.posts.list(user.id);
  }

  @Post()
  @HttpCode(201)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'channel-post.create', limit: 10, windowSec: 3600, by: 'user' })
  create(@Body() dto: CreatePostDto, @CurrentUser() user: AuthUser) {
    return this.posts.create(user.id, dto.channel, dto.quizPublicId);
  }

  @Delete(':id')
  stop(@Param() p: IdParam, @CurrentUser() user: AuthUser) {
    return this.posts.stop(user.id, p.id);
  }
}
