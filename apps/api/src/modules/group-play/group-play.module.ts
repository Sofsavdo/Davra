import { Module } from '@nestjs/common';
import { BashoratService } from '../bot/bashorat.service';
import { BotModule } from '../bot/bot.module';
import { GroupDailyService } from './group-daily.service';
import { GroupQuizService } from './group-quiz.service';

/** In-chat group games (Q119, Q120): used by the bot's update handlers and by the worker. */
@Module({
  imports: [BotModule],
  providers: [BashoratService, GroupQuizService, GroupDailyService],
  exports: [BashoratService, GroupQuizService, GroupDailyService],
})
export class GroupPlayModule {}
