import { PrizeReviewsController } from './prize-reviews.controller';
import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { MyPrizesController } from './my-prizes.controller';
import { PrizeFraudService } from './prize-fraud.service';
import { ReferralService } from './referral.service';
import { SettingsModule } from '../settings/settings.module';
import { PrizeAwardService } from './prize-award.service';
import { PrizeLifecycleModule } from './prize-lifecycle.module';
import { PrizeWebhookController } from './prize-webhook.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrizesController } from './prizes.controller';
import { SellzenConnectorController } from './sellzen-connector.controller';
import { SellzenConnectorModule } from './sellzen-connector.module';
import { PrizesService } from './prizes.service';
import { VoucherAssignmentService } from './voucher-assignment.service';

@Module({
  imports: [PrizeLifecycleModule, NotificationsModule, SettingsModule, SellzenConnectorModule],
  controllers: [
    PrizesController,
    PrizeReviewsController,
    SellzenConnectorController,
    MyPrizesController,
    PrizeWebhookController,
  ],
  providers: [
    PrizesService,
    VoucherAssignmentService,
    PrizeAwardService,
    PrizeFraudService,
    ReferralService,
    AuthGuard,
  ],
  exports: [
    VoucherAssignmentService,
    PrizesService,
    PrizeAwardService,
    ReferralService,
    PrizeFraudService,
    PrizeLifecycleModule,
  ],
})
export class PrizesModule {}
