import { Module } from '@nestjs/common';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { MemoryGame } from './memory.game';

@Module({ imports: [GameEngineModule], providers: [MemoryGame] })
export class MemoryModule {}
