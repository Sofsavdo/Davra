import { PrizeReviewsController } from './prize-reviews.controller';
import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { MyPrizesController } from './my-prizes.controller';
import { ReferralService } from './referral.service';
import { SettingsModule } from '../settings/settings.module';
import { PrizeAwardModule } from './prize-award.module';
import { PrizeLifecycleModule } from './prize-lifecycle.module';
import { PrizeWebhookController } from './prize-webhook.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrizesController } from './prizes.controller';
import { SellzenConnectorController } from './sellzen-connector.controller';
import { SellzenConnectorModule } from './sellzen-connector.module';
import { PrizesService } from './prizes.service';

@Module({
  imports: [
    PrizeAwardModule,
    PrizeLifecycleModule,
    NotificationsModule,
    SettingsModule,
    SellzenConnectorModule,
  ],
  controllers: [
    PrizesController,
    PrizeReviewsController,
    SellzenConnectorController,
    MyPrizesController,
    PrizeWebhookController,
  ],
  providers: [PrizesService, ReferralService, AuthGuard],
  exports: [PrizeAwardModule, PrizesService, ReferralService, PrizeLifecycleModule],
})
export class PrizesModule {}
