import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { CampaignsModule } from '../sponsors/campaigns.module';
import { AdsController } from './ads.controller';
import { AdsService } from './ads.service';

@Module({
  imports: [CampaignsModule, SettingsModule],
  controllers: [AdsController],
  providers: [AdsService],
  exports: [AdsService],
})
export class AdsModule {}
