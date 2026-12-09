import { Module } from '@nestjs/common';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { IqController } from './iq.controller';
import { IqGame } from './iq.game';

@Module({ imports: [GameEngineModule], controllers: [IqController], providers: [IqGame] })
export class IqModule {}
