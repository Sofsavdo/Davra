import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module';
import { PrizesModule } from '../prizes/prizes.module';
import { SettingsModule } from '../settings/settings.module';
import { RecommendationsController } from './recommendations.controller';
import { RecommendationsService } from './recommendations.service';

@Module({
  imports: [PrizesModule, TasksModule, SettingsModule],
  controllers: [RecommendationsController],
  providers: [RecommendationsService],
  exports: [RecommendationsService],
})
export class RecommendationsModule {}
