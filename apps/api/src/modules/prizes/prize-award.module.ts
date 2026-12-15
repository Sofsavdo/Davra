import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { PrizeAwardService } from './prize-award.service';
import { PrizeFraudService } from './prize-fraud.service';
import { VoucherAssignmentService } from './voucher-assignment.service';

/** Worker-safe prize awarding (anti-fraud, review, voucher assignment): no controllers, no admin guard. */
@Module({
  imports: [NotificationsModule, SettingsModule],
  providers: [PrizeAwardService, PrizeFraudService, VoucherAssignmentService],
  exports: [PrizeAwardService, PrizeFraudService, VoucherAssignmentService],
})
export class PrizeAwardModule {}
