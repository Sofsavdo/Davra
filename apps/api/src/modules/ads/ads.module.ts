import { Module } from '@nestjs/common';
import { CampaignsModule } from '../sponsors/campaigns.module';
import { AdsController } from './ads.controller';
import { AdsService } from './ads.service';

@Module({
  imports: [CampaignsModule],
  controllers: [AdsController],
  providers: [AdsService],
  exports: [AdsService],
})
export class AdsModule {}
