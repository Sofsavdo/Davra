import { Module } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';

/** Campaign state changes and the auto start/finish tick; shared by the API and the worker. */
@Module({ providers: [CampaignsService], exports: [CampaignsService] })
export class CampaignsModule {}
