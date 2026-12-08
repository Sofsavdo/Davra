import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { GameEngineModule } from '../game-engine/game-engine.module';
import { SettingsModule } from '../settings/settings.module';
import { RoomsController } from './rooms.controller';
import { RoomsGateway } from './rooms.gateway';
import { RoomsService } from './rooms.service';

@Module({
  imports: [GameEngineModule, SettingsModule],
  controllers: [RoomsController],
  providers: [RoomsService, RoomsGateway, AuthGuard, OptionalAuthGuard],
})
export class RoomsModule {}
