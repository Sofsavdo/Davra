import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { MyPrizesController } from './my-prizes.controller';
import { PrizesController } from './prizes.controller';
import { PrizesService } from './prizes.service';
import { VoucherAssignmentService } from './voucher-assignment.service';

@Module({
  controllers: [PrizesController, MyPrizesController],
  providers: [PrizesService, VoucherAssignmentService, AuthGuard],
  exports: [VoucherAssignmentService, PrizesService],
})
export class PrizesModule {}
