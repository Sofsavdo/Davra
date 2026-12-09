import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { AlertsModule } from '../alerts/alerts.module';
import { BotModule } from '../bot/bot.module';
import { CampaignsModule } from '../sponsors/campaigns.module';
import { GateController } from './gate.controller';
import { GateRecheckService } from './gate-recheck.service';
import { GateService } from './gate.service';

@Module({
  imports: [AlertsModule, BotModule, CampaignsModule],
  controllers: [GateController],
  providers: [GateService, GateRecheckService, AuthGuard],
  exports: [GateService, GateRecheckService],
})
export class GateModule {}
