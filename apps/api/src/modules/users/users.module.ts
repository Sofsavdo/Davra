import { Module } from '@nestjs/common';
import { MeController } from './me.controller';
import { UserMergeService } from './user-merge.service';
import { UsersService } from './users.service';

@Module({
  controllers: [MeController],
  providers: [UsersService, UserMergeService],
  exports: [UsersService, UserMergeService],
})
export class UsersModule {}
