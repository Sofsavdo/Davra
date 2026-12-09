import { Module } from '@nestjs/common';
import { AuthGuard } from '../../common/auth/auth.guard';
import { TasksModule } from '../tasks/tasks.module';
import { GateController } from './gate.controller';
import { GateService } from './gate.service';

@Module({
  imports: [TasksModule],
  controllers: [GateController],
  providers: [GateService, AuthGuard],
  exports: [GateService],
})
export class GateModule {}
