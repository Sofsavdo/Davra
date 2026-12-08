import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrizeLifecycleService } from './prize-lifecycle.service';

/** Worker-safe part of the prizes domain: no controllers, no admin guard. */
@Module({
  imports: [NotificationsModule],
  providers: [PrizeLifecycleService],
  exports: [PrizeLifecycleService],
})
export class PrizeLifecycleModule {}
