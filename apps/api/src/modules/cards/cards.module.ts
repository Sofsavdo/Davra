import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { ModerationModule } from '../moderation/moderation.module';
import { PrizesModule } from '../prizes/prizes.module';
import { SeasonsModule } from '../seasons/seasons.module';
import { ShareModule } from '../share/share.module';
import { AdminCardsController } from './admin-cards.controller';
import { CardsController } from './cards.controller';
import { CardsService } from './cards.service';

@Module({
  imports: [ModerationModule, PrizesModule, SeasonsModule, ShareModule],
  controllers: [CardsController, AdminCardsController],
  providers: [CardsService, AuthGuard],
  exports: [CardsService],
})
export class CardsModule {}
