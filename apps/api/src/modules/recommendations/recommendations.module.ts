import { Module } from '@nestjs/common';
import { GateModule } from '../gate/gate.module';
import { PrizesModule } from '../prizes/prizes.module';
import { SettingsModule } from '../settings/settings.module';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [PrizesModule, GateModule, SettingsModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService],
  exports: [RecommendationsService],
})
export class RecommendationsModule {}
