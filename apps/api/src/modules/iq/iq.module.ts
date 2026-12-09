import { Module } from '@nestjs/common';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { IqGame } from './iq.game';

@Module({ imports: [GameEngineModule], providers: [IqGame] })
export class IqModule {}
