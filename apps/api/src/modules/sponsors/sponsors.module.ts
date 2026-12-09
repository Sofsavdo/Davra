import { Module } from '@nestjs/common';
import { AdsModule } from '../ads/ads.module';
import { FinanceModule } from '../finance/finance.module';
import { GateModule } from '../gate/gate.module';
import { PrizesModule } from '../prizes/prizes.module';
import { ModerationModule } from '../moderation/moderation.module';
import { AdminSponsorsController } from './admin-sponsors.controller';
import { CabinetController } from './cabinet.controller';
import { CabinetService } from './cabinet.service';
import { CampaignsModule } from './campaigns.module';
import { UploadsModule } from '../uploads/uploads.module';
import { SponsorApplicationController } from './sponsor-application.controller';

@Module({
  imports: [
    PrizesModule,
    ModerationModule,
    CampaignsModule,
    GateModule,
    AdsModule,
    FinanceModule,
    UploadsModule,
  ],
  controllers: [AdminSponsorsController, CabinetController, SponsorApplicationController],
  providers: [CabinetService],
})
export class SponsorsModule {}
