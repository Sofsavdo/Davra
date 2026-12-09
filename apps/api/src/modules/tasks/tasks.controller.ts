import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import { TasksService } from './tasks.service';

/** Tasks a person may do for XP: join a channel, follow a page (TZ 3, 5.1, 6.5). */
@ApiTags('sponsor-tasks')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('sponsor-tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.tasks.list(user.id);
  }

  /** The link was opened (starts an Instagram task). */
  @Post(':id/open')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'tasks.open', limit: 60, windowSec: 600, by: 'user' })
  open(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.open(user.id, id);
  }

  /** "Check" for a channel (the bot asks Telegram), "Done" for Instagram. */
  @Post(':id/complete')
  @HttpCode(200)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'tasks.complete', limit: 30, windowSec: 600, by: 'user' })
  complete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.complete(user.id, id);
  }
}
