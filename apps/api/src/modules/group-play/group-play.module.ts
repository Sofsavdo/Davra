import { Module } from '@nestjs/common';
import { BashoratService } from '../bot/bashorat.service';
import { BotModule } from '../bot/bot.module';
import { PrizeAwardModule } from '../prizes/prize-award.module';
import { SettingsModule } from '../settings/settings.module';
import { GroupDailyService } from './group-daily.service';
import { GroupQuizService } from './group-quiz.service';
import { GroupRewardsService } from './group-rewards.service';

/** In-chat group games (Q119, Q120, Q121): used by the bot's update handlers and by the worker. */
@Module({
  imports: [BotModule, PrizeAwardModule, SettingsModule],
  providers: [BashoratService, GroupQuizService, GroupDailyService, GroupRewardsService],
  exports: [BashoratService, GroupQuizService, GroupDailyService, GroupRewardsService],
})
export class GroupPlayModule {}
