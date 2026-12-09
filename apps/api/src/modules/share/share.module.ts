import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { ShareEventsService } from './share-events.service';
import { BotModule } from '../bot/bot.module';
import { ShareConfigController, ShareController } from './share.controller';

@Module({
  imports: [BotModule],
  controllers: [ShareController, ShareConfigController],
  providers: [ShareEventsService, AuthGuard, OptionalAuthGuard],
  exports: [ShareEventsService],
})
export class ShareModule {}
