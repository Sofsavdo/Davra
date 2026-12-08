import { Module } from '@nestjs/common';
import { AdsModule } from '../ads/ads.module';
import { FinanceModule } from '../finance/finance.module';
import { GateModule } from '../gate/gate.module';
import { ModerationModule } from '../moderation/moderation.module';
import { AdminSponsorsController } from './admin-sponsors.controller';
import { CabinetController } from './cabinet.controller';
import { CabinetService } from './cabinet.service';
import { CampaignsModule } from './campaigns.module';
import { SponsorApplicationController } from './sponsor-application.controller';

@Module({
  imports: [ModerationModule, CampaignsModule, GateModule, AdsModule, FinanceModule],
  controllers: [AdminSponsorsController, CabinetController, SponsorApplicationController],
  providers: [CabinetService],
})
export class SponsorsModule {}
