import { Module } from '@nestjs/common';
import { BotModule } from '../bot/bot.module';
import { NotificationProcessor } from './notification.processor';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [BotModule],
  providers: [NotificationsService, NotificationProcessor],
  exports: [NotificationsService, NotificationProcessor],
})
export class NotificationsModule {}
