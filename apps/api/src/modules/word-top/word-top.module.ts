import { Module } from '@nestjs/common';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { AdminWordTopController } from './admin-word-top.controller';
import { WordTopGame } from './word-top.game';

@Module({
  imports: [GameEngineModule],
  controllers: [AdminWordTopController],
  providers: [WordTopGame],
})
export class WordTopModule {}
