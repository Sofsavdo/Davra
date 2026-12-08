import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { BotModule } from '../bot/bot.module';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { SettingsModule } from '../settings/settings.module';
import { GroupChallengesController } from './group-challenges.controller';
import { GroupChallengesService } from './group-challenges.service';

@Module({
  imports: [BotModule, GameEngineModule, SettingsModule],
  controllers: [GroupChallengesController],
  providers: [GroupChallengesService, AuthGuard, OptionalAuthGuard],
  exports: [GroupChallengesService],
})
export class GroupChallengesModule {}
