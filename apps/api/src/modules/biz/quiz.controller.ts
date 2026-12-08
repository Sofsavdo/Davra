import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  AuthGuard,
  CurrentUser,
  OptionalAuthGuard,
  ViewerUser,
} from '../../common/auth/auth.guard';
import { PublicIdPipe } from '../../common/public-id.pipe';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { type AuthUser } from '../../common/request';
import {
  AnswerResultDto,
  AnsweredQuizDto,
  AuthorQuizDto,
  CreateQuizDto,
  LeaderboardDto,
  RecapItemDto,
  PublicQuizDto,
  QuizSummaryDto,
  SetChoiceDto,
  SubmitAnswersDto,
} from './biz.dto';
import { ModerationService } from '../moderation/moderation.service';
import { ReportDto } from '../letters/letters.dto';
import { GateService } from '../gate/gate.service';
import { QuizService } from './quiz.service';

@ApiTags('biz')
@Controller('quizzes')
export class QuizController {
  constructor(
    private readonly quizzes: QuizService,
    private readonly moderation: ModerationService,
    private readonly gate: GateService,
  ) {}

  @Post(':publicId/report')
  @HttpCode(204)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'quiz.report', limit: 60, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: '3 reports hide the quiz (TZ 7.1)' })
  async report(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
    @Body() dto: ReportDto,
  ): Promise<void> {
    await this.quizzes.assertReportable(user.id, publicId);
    await this.moderation.report(user.id, 'quiz', publicId, dto.reason);
  }

  @Post()
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'quiz.create', limit: 30, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiOkResponse({ type: AuthorQuizDto })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateQuizDto,
    @Headers('x-davra-surface') surface?: string,
  ): Promise<AuthorQuizDto> {
    // The channel gate stands only before creating own content, and only inside the Mini App (TZ 5.1).
    await this.gate.assertPassed(user.id, surface);
    const quiz = await this.quizzes.create(user.id, dto.questionCount, dto.lang);
    await this.gate.markCreated(user.id).catch(() => undefined);
    return quiz;
  }

  @Get(':publicId')
  @UseGuards(OptionalAuthGuard)
  @ApiOkResponse({
    type: PublicQuizDto,
    description: 'Public, no login; never contains correct answers',
  })
  getPublic(
    @Param('publicId', PublicIdPipe) publicId: string,
    @ViewerUser() viewer?: AuthUser,
  ): Promise<PublicQuizDto> {
    return this.quizzes.getPublic(publicId, viewer?.id);
  }

  @Get(':publicId/leaderboard')
  @UseGuards(OptionalAuthGuard)
  @ApiOkResponse({ type: LeaderboardDto })
  leaderboard(
    @Param('publicId', PublicIdPipe) publicId: string,
    @ViewerUser() viewer?: AuthUser,
  ): Promise<LeaderboardDto> {
    return this.quizzes.leaderboard(publicId, viewer?.id);
  }

  @Get(':publicId/my-recap')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: [RecapItemDto],
    description: 'Only after the viewer has used their single attempt; never before',
  })
  myRecap(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
  ): Promise<RecapItemDto[]> {
    return this.quizzes.myRecap(publicId, user.id);
  }

  @Post(':publicId/answers')
  @HttpCode(200)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'quiz.answer', limit: 60, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiOkResponse({ type: AnswerResultDto })
  answer(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
    @Body() dto: SubmitAnswersDto,
  ): Promise<AnswerResultDto> {
    return this.quizzes.submitAnswers(user.id, publicId, dto);
  }

  @Get(':publicId/edit')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: AuthorQuizDto, description: 'Author only' })
  getForAuthor(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
  ): Promise<AuthorQuizDto> {
    return this.quizzes.getForAuthor(user.id, publicId);
  }

  @Post(':publicId/questions/:position/replace')
  @HttpCode(200)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'quiz.replace', limit: 200, windowSec: 3600, by: 'user' })
  @ApiBearerAuth()
  @ApiOkResponse({ type: AuthorQuizDto, description: '"Another question"' })
  replace(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
    @Param('position', ParseIntPipe) position: number,
  ): Promise<AuthorQuizDto> {
    return this.quizzes.replaceQuestion(user.id, publicId, position);
  }

  @Put(':publicId/questions/:position/choice')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({
    type: AuthorQuizDto,
    description: "Author's own answer; rescoring if published",
  })
  setChoice(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
    @Param('position', ParseIntPipe) position: number,
    @Body() dto: SetChoiceDto,
  ): Promise<AuthorQuizDto> {
    return this.quizzes.setChoice(user.id, publicId, position, dto.choice);
  }

  @Post(':publicId/publish')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOkResponse({ type: AuthorQuizDto })
  publish(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
  ): Promise<AuthorQuizDto> {
    return this.quizzes.publish(user.id, publicId);
  }

  @Delete(':publicId')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('publicId', PublicIdPipe) publicId: string,
  ): Promise<void> {
    await this.quizzes.remove(user.id, publicId);
  }
}

@ApiTags('biz')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('me/quizzes')
export class MyQuizzesController {
  constructor(private readonly quizzes: QuizService) {}

  @Get()
  @ApiOkResponse({ type: [QuizSummaryDto] })
  list(@CurrentUser() user: AuthUser): Promise<QuizSummaryDto[]> {
    return this.quizzes.listMine(user.id);
  }

  @Get('answered')
  @ApiOkResponse({
    type: [AnsweredQuizDto],
    description: "Friends' quizzes I answered, with my rank",
  })
  answered(@CurrentUser() user: AuthUser): Promise<AnsweredQuizDto[]> {
    return this.quizzes.listAnswered(user.id);
  }
}
