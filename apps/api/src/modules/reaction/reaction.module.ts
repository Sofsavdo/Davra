import { Module } from '@nestjs/common';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { ReactionGame } from './reaction.game';

@Module({ imports: [GameEngineModule], providers: [ReactionGame] })
export class ReactionModule {}
