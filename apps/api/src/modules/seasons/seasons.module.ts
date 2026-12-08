import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { SeasonsController } from './seasons.controller';
import { SeasonsService } from './seasons.service';

@Module({
  controllers: [SeasonsController],
  providers: [SeasonsService, AuthGuard],
  exports: [SeasonsService],
})
export class SeasonsModule {}
