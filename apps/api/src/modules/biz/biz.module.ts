import { Module } from '@nestjs/common';
import { AuthGuard, OptionalAuthGuard } from '../../common/auth/auth.guard';
import { GateModule } from '../gate/gate.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RegionsModule } from '../regions/regions.module';
import { ShareModule } from '../share/share.module';
import { UsersModule } from '../users/users.module';
import { QuestionQualityService } from './question-quality.service';
import { MyQuizzesController, QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';

@Module({
  imports: [RegionsModule, UsersModule, ShareModule, NotificationsModule, GateModule],
  controllers: [QuizController, MyQuizzesController],
  providers: [QuizService, QuestionQualityService, AuthGuard, OptionalAuthGuard],
  exports: [QuizService, QuestionQualityService],
})
export class BizModule {}
