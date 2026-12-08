import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { BotModule } from '../bot/bot.module';
import { ChannelPostsController } from './channel-posts.controller';
import { ChannelPostsService } from './channel-posts.service';

@Module({
  imports: [BotModule],
  controllers: [ChannelPostsController],
  providers: [ChannelPostsService, AuthGuard],
  exports: [ChannelPostsService],
})
export class ChannelPostsModule {}
