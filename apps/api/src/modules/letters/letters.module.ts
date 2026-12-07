import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { NotificationsModule } from '../notifications/notifications.module';
import { ShareModule } from '../share/share.module';
import { UsersModule } from '../users/users.module';
import { BlocksController, LettersController } from './letters.controller';
import { LettersService } from './letters.service';
import { LettersDailyService } from './letters-daily.service';

@Module({
  imports: [UsersModule, ShareModule, NotificationsModule],
  controllers: [LettersController, BlocksController],
  providers: [LettersService, LettersDailyService, AuthGuard, OptionalAuthGuard],
  exports: [LettersService, LettersDailyService],
})
export class LettersModule {}
