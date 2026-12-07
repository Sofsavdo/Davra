import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { ShareEventsService } from './share-events.service';
import { ShareController } from './share.controller';

@Module({
  controllers: [ShareController],
  providers: [ShareEventsService, AuthGuard, OptionalAuthGuard],
  exports: [ShareEventsService],
})
export class ShareModule {}
