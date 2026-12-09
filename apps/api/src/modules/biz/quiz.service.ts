import { personalize } from './personalize';
import { nextTier, tierFor } from '@davra/shared';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { newPublicId } from '../../common/crypto';
import { type Prisma } from '../../generated/prisma/client';
import { SettingsService } from '../settings/settings.service';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { elementsFor, parseSkin } from '../seasons/season-rules';
import { RegionsService } from '../regions/regions.service';
import { ShareEventsService } from '../share/share-events.service';
import { UserMergeService } from '../users/user-merge.service';
import {
  type AnswerResultDto,
  type AnsweredQuizDto,
  type AuthorQuizDto,
  type LeaderboardDto,
  type RecapItemDto,
  type PublicQuizDto,
  type QuestionOptionDto,
  type QuizSummaryDto,
  type SubmitAnswersDto,
  type TierProgressDto,
} from './biz.dto';
import {
  type CandidateQuestion,
  NotEnoughQuestionsError,
  pickReplacement,
  selectQuestions,
} from './question-selector';

type Tx = Prisma.TransactionClient;

const LEADERBOARD_LIMIT = 100;

const authorQuizInclude = {
  season: { select: { code: true } },
  author: { select: { displayName: true } },
  questions: {
    orderBy: { position: 'asc' },
    include: { question: { select: { text: true, options: true, section: true } } },
  },
} as const satisfies Prisma.QuizInclude;

type AuthorQuizRow = Prisma.QuizGetPayload<{ include: typeof authorQuizInclude }>;

export function progressFor(friendsAnswered: number): TierProgressDto {
  const next = nextTier(friendsAnswered);
  return {
    tier: tierFor(friendsAnswered),
    friendsAnswered,
    nextTier: next?.tier ?? null,
    remaining: next?.remaining ?? null,
  };
}

function quizNotFound(): NotFoundException {
  return new NotFoundException({ code: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
}

/**
 * BIZ friendship test (TZ 4.1). The author's choices are the correct answers: they are returned
 * only to the author and are compared with a friend's choices on the server.
 */
@Injectable()
export class QuizService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly merges: UserMergeService,
    private readonly shareEvents: ShareEventsService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly regions: RegionsService,
  ) {}

  onModuleInit(): void {
    this.merges.register({ name: 'biz', merge: (tx, from, to) => this.mergeUsers(tx, from, to) });
  }

  // ------------------------------------------------------------------ author

  async create(userId: string, questionCount: number, lang?: string): Promise<AuthorQuizDto> {
    await this.settings.assertGameEnabled('biz');
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { lang: true, ageGroup: true },
    });
    await this.assertCanCreate(userId, user.ageGroup);

    // The page language wins over the saved profile language, so the UI and the questions never mix.
    const quizLang = lang ?? user.lang;
    const season = await this.activeSeason();
    const candidates = await this.candidates(quizLang, season?.id ?? null);
    let picked: CandidateQuestion[];
    try {
      picked = selectQuestions(questionCount, candidates, Math.random);
    } catch (error) {
      if (error instanceof NotEnoughQuestionsError) {
        throw new ConflictException({
          code: 'NOT_ENOUGH_QUESTIONS',
          message: 'Question bank is too small for this language',
        });
      }
      throw error;
    }

    const quiz = await this.prisma.quiz.create({
      data: {
        publicId: newPublicId(),
        authorId: userId,
        lang: quizLang,
        seasonId: season?.id ?? null,
        questionCount,
        questions: {
          create: picked.map((q, position) => ({ position, questionId: q.id })),
        },
      },
      include: authorQuizInclude,
    });
    await this.shareEvents.record({
      objectType: 'quiz',
      objectId: quiz.publicId,
      event: 'create',
      userId,
    });
    // A created quiz lights its author's region (TZ 2.1); it never blocks creating.
    await this.regions
      .award(userId, await this.settings.get('regions.points_per_quiz'), 'quiz', quiz.publicId)
      .catch(() => undefined);
    return this.toAuthorDto(quiz);
  }

  async getForAuthor(userId: string, publicId: string): Promise<AuthorQuizDto> {
    return this.toAuthorDto(await this.findOwned(this.prisma, userId, publicId));
  }

  /** "Another question" (TZ 4.1): only while the quiz is a draft. */
  async replaceQuestion(
    userId: string,
    publicId: string,
    position: number,
  ): Promise<AuthorQuizDto> {
    const quiz = await this.findOwned(this.prisma, userId, publicId);
    if (quiz.status !== 'draft') {
      throw new ConflictException({
        code: 'QUIZ_PUBLISHED',
        message: 'Published quizzes keep their questions',
      });
    }
    const current = quiz.questions.find((q) => q.position === position);
    if (!current)
      throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'No such question' });

    const candidates = await this.candidates(quiz.lang, quiz.seasonId);
    const used = new Set(quiz.questions.map((q) => q.questionId));
    const currentCandidate = candidates.find((c) => c.id === current.questionId) ?? {
      id: current.questionId,
      section: current.question.section,
    };
    const replacement = pickReplacement(currentCandidate, used, candidates, Math.random);
    if (!replacement) {
      throw new ConflictException({
        code: 'NO_MORE_QUESTIONS',
        message: 'No other questions left',
      });
    }
    await this.prisma.quizQuestion.update({
      where: { id: current.id },
      data: { questionId: replacement.id, authorChoice: null },
    });
    return this.getForAuthor(userId, publicId);
  }

  /**
   * Sets the author's own answer. On a published quiz this is the "change my answers" action
   * (TZ 4.1): existing friend scores and the question statistics are corrected in one transaction.
   */
  async setChoice(
    userId: string,
    publicId: string,
    position: number,
    choice: number,
  ): Promise<AuthorQuizDto> {
    await this.prisma.$transaction(async (tx) => {
      const quiz = await this.findOwned(tx, userId, publicId);
      await this.lockQuiz(tx, quiz.id);
      const question = quiz.questions.find((q) => q.position === position);
      if (!question)
        throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'No such question' });
      const previous = question.authorChoice;
      if (previous === choice) return;

      await tx.quizQuestion.update({ where: { id: question.id }, data: { authorChoice: choice } });
      if (quiz.status !== 'published' || previous === null) return;

      const index = position + 1; // PostgreSQL arrays are 1-based
      await tx.$executeRaw`
        UPDATE question_bank
        SET author_picks[${previous + 1}::int] = author_picks[${previous + 1}::int] - 1,
            author_picks[${choice + 1}::int] = author_picks[${choice + 1}::int] + 1
        WHERE id = ${question.questionId}::uuid`;
      const [delta] = await tx.$queryRaw<{ gained: number; lost: number }[]>`
        SELECT count(*) FILTER (WHERE choices[${index}::int] = ${choice}::int)::int AS gained,
               count(*) FILTER (WHERE choices[${index}::int] = ${previous}::int)::int AS lost
        FROM quiz_answers WHERE quiz_id = ${quiz.id}::uuid`;
      await tx.$executeRaw`
        UPDATE quiz_answers
        SET score = score
          + CASE WHEN choices[${index}::int] = ${choice}::int THEN 1 ELSE 0 END
          - CASE WHEN choices[${index}::int] = ${previous}::int THEN 1 ELSE 0 END
        WHERE quiz_id = ${quiz.id}::uuid`;
      if (delta && delta.gained !== delta.lost) {
        await tx.$executeRaw`
          UPDATE question_bank SET friend_correct = friend_correct + ${delta.gained - delta.lost}::int
          WHERE id = ${question.questionId}::uuid`;
      }
    });
    return this.getForAuthor(userId, publicId);
  }

  async publish(userId: string, publicId: string): Promise<AuthorQuizDto> {
    await this.prisma.$transaction(async (tx) => {
      const quiz = await this.findOwned(tx, userId, publicId);
      if (quiz.status === 'published') return;
      if (quiz.questions.some((q) => q.authorChoice === null)) {
        throw new ConflictException({
          code: 'QUIZ_INCOMPLETE',
          message: 'Answer every question first',
        });
      }
      const updated = await tx.quiz.updateMany({
        where: { id: quiz.id, status: 'draft' },
        data: { status: 'published', publishedAt: new Date() },
      });
      if (updated.count === 0) return;
      const ids = quiz.questions.map((q) => q.questionId);
      const slots = quiz.questions.map((q) => (q.authorChoice ?? 0) + 1);
      await tx.$executeRaw`
        UPDATE question_bank qb
        SET author_picks[v.slot] = qb.author_picks[v.slot] + 1
        FROM unnest(${ids}::uuid[], ${slots}::int[]) AS v(id, slot)
        WHERE qb.id = v.id`;
    });
    await this.shareEvents.record({
      objectType: 'quiz',
      objectId: publicId,
      event: 'publish',
      userId,
    });
    return this.getForAuthor(userId, publicId);
  }

  /** Soft delete (TZ 4.1); friends' answers stay for the statistics. */
  async remove(userId: string, publicId: string): Promise<void> {
    const quiz = await this.findOwned(this.prisma, userId, publicId);
    await this.prisma.quiz.update({ where: { id: quiz.id }, data: { status: 'deleted' } });
  }

  /** A quiz can be reported only while published and never by its own author. */
  async assertReportable(userId: string, publicId: string): Promise<void> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { publicId },
      select: { status: true, authorId: true },
    });
    if (!quiz || quiz.status !== 'published' || quiz.authorId === userId) throw quizNotFound();
  }

  async listMine(userId: string): Promise<QuizSummaryDto[]> {
    const quizzes = await this.prisma.quiz.findMany({
      where: { authorId: userId, status: { not: 'deleted' } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return quizzes.map((q) => ({
      publicId: q.publicId,
      status: q.status,
      questionCount: q.questionCount,
      progress: progressFor(q.friendsAnswered),
      createdAt: q.createdAt.toISOString(),
    }));
  }

  /** Friends' quizzes the user has answered, with the user's place among everyone who answered. */
  async listAnswered(userId: string): Promise<AnsweredQuizDto[]> {
    const answers = await this.prisma.quizAnswer.findMany({
      where: { userId, quiz: { status: 'published', authorId: { not: userId } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        quiz: {
          select: {
            id: true,
            publicId: true,
            questionCount: true,
            friendsAnswered: true,
            author: { select: { displayName: true } },
          },
        },
      },
    });
    return Promise.all(
      answers.map(async (a) => ({
        publicId: a.quiz.publicId,
        authorName: a.quiz.author.displayName,
        score: a.score,
        questionCount: a.quiz.questionCount,
        total: a.quiz.friendsAnswered,
        rank: await this.rankOf(this.prisma, a.quiz.id, a.score, a.createdAt),
      })),
    );
  }

  // ------------------------------------------------------------------ friend

  /** Public view: no gate, no login (TZ 2.2) and never the author's choices (TZ 4.1). */
  /** The author's secret-letter box (created on first need): the friend's next step after a result (TZ 4.2). */
  private async letterBoxIdOf(ownerId: string): Promise<string> {
    const find = () => this.prisma.letterBox.findUnique({ where: { ownerId } });
    const existing = await find();
    if (existing) return existing.publicId;
    // ON CONFLICT DO NOTHING: two first readers must not fail each other.
    await this.prisma.letterBox.createMany({
      data: [{ ownerId, publicId: newPublicId() }],
      skipDuplicates: true,
    });
    return (await find())!.publicId;
  }

  async getPublic(publicId: string, viewerId: string | undefined): Promise<PublicQuizDto> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { publicId },
      include: {
        author: { select: { displayName: true, publicId: true } },
        season: { select: { code: true, skin: true } },
        questions: {
          orderBy: { position: 'asc' },
          select: { position: true, question: { select: { text: true, options: true } } },
        },
      },
    });
    if (
      !quiz ||
      (quiz.status !== 'published' && quiz.authorId !== viewerId) ||
      quiz.status === 'deleted'
    ) {
      throw quizNotFound();
    }
    let myResult: PublicQuizDto['myResult'] = null;
    if (viewerId) {
      const answer = await this.prisma.quizAnswer.findUnique({
        where: { quizId_userId: { quizId: quiz.id, userId: viewerId } },
      });
      if (answer) {
        myResult = {
          score: answer.score,
          total: quiz.questionCount,
          rank: await this.rankOf(this.prisma, quiz.id, answer.score, answer.createdAt),
        };
      }
    }
    return {
      publicId: quiz.publicId,
      authorName: quiz.author.displayName,
      authorPublicId: quiz.author.publicId,
      authorLetterBoxId: await this.letterBoxIdOf(quiz.authorId),
      lang: quiz.lang,
      questionCount: quiz.questionCount,
      friendsAnswered: quiz.friendsAnswered,
      seasonCode: quiz.season?.code ?? null,
      skin: (() => {
        // Every friend answer adds one piece to the season's picture ("the answer is the game").
        const skin = quiz.season ? parseSkin(quiz.season.skin) : null;
        return skin ? { ...skin, elements: elementsFor(skin, quiz.friendsAnswered) } : null;
      })(),
      isAuthor: quiz.authorId === viewerId,
      questions: quiz.questions.map((q) => ({
        position: q.position,
        text: personalize(q.question.text, quiz.author.displayName),
        options: q.question.options as unknown as QuestionOptionDto[],
      })),
      myResult,
    };
  }

  /** One attempt per friend (TZ 4.1), scored on the server. Returns only the score and rank. */
  async submitAnswers(
    userId: string,
    publicId: string,
    dto: SubmitAnswersDto,
  ): Promise<AnswerResultDto> {
    await this.settings.assertGameEnabled('biz');
    const result = await this.prisma.$transaction(async (tx) => {
      const quiz = await tx.quiz.findUnique({
        where: { publicId },
        include: { author: { select: { displayName: true } } },
      });
      if (!quiz || quiz.status !== 'published') throw quizNotFound();
      if (quiz.authorId === userId) {
        throw new ForbiddenException({
          code: 'OWN_QUIZ',
          message: 'Authors do not answer their own quiz',
        });
      }
      // KEY SHARE: answers to one quiz run side by side, yet wait for (and hold off) the author's
      // "change my answers" rescoring, which takes FOR UPDATE. A plain FOR UPDATE here made every
      // answer to a viral quiz queue behind the previous one.
      await tx.$queryRaw`SELECT id FROM quizzes WHERE id = ${quiz.id}::uuid FOR KEY SHARE`;
      const questions = await tx.quizQuestion.findMany({
        where: { quizId: quiz.id },
        orderBy: { position: 'asc' },
        select: { questionId: true, authorChoice: true },
      });
      if (dto.choices.length !== questions.length) {
        throw new ConflictException({
          code: 'ANSWER_COUNT_MISMATCH',
          message: 'Answer every question once',
        });
      }
      const hits = questions.map((q, i) => (q.authorChoice === dto.choices[i] ? 1 : 0));
      const score = hits.reduce<number>((a, b) => a + b, 0);

      const existing = await tx.quizAnswer.findUnique({
        where: { quizId_userId: { quizId: quiz.id, userId } },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          code: 'ALREADY_ANSWERED',
          message: 'Only one attempt is allowed',
        });
      }
      await this.assertDeviceAllowed(tx, quiz.id, userId, dto.deviceId);
      const answer = await tx.quizAnswer.create({
        data: { quizId: quiz.id, userId, choices: dto.choices, score, deviceId: dto.deviceId },
      });
      // Last statement before commit: the counter's row lock is the only one answers to the same
      // quiz queue on, so it is held for as short a time as possible.
      const updated = await tx.quiz.update({
        where: { id: quiz.id },
        data: { friendsAnswered: { increment: 1 } },
        select: { friendsAnswered: true },
      });
      return {
        quizId: quiz.id,
        createdAt: answer.createdAt,
        questions,
        hits,
        score,
        total: questions.length,
        authorName: quiz.author.displayName,
        friendsAnswered: updated.friendsAnswered,
        authorId: quiz.authorId,
      };
    });
    // Question statistics are shared by every quiz, so they are updated outside the answer's
    // transaction (holding those rows until commit made all answers platform-wide queue), in id
    // order so two concurrent updates cannot deadlock.
    const stats = result.questions
      .map((q, i) => ({ id: q.questionId, hit: result.hits[i]! }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    await this.prisma.$executeRaw`
      UPDATE question_bank qb
      SET friend_answers = qb.friend_answers + 1, friend_correct = qb.friend_correct + v.hit
      FROM unnest(${stats.map((x) => x.id)}::uuid[], ${stats.map((x) => x.hit)}::int[]) AS v(id, hit)
      WHERE qb.id = v.id`;
    const rank = await this.rankOf(this.prisma, result.quizId, result.score, result.createdAt);
    const { authorId } = result;
    const response: AnswerResultDto = {
      score: result.score,
      total: result.total,
      rank,
      authorName: result.authorName,
      friendsAnswered: result.friendsAnswered,
    };
    // TZ 4.1: the author hears about every new answer (≤ 5 a day, then a digest).
    const friend = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });
    await this.notifications.notify(authorId, 'quiz_answer', {
      publicId,
      friendName: friend?.displayName ?? '',
      score: response.score,
      total: response.total,
    });
    const refUserId = await this.shareEvents.userIdByPublicId(dto.ref);
    await this.shareEvents.record({
      objectType: 'quiz',
      objectId: publicId,
      event: 'answer',
      userId,
      refUserId,
      src: dto.src,
    });
    return response;
  }

  /**
   * "What the author really picked" for a friend who has already used their single attempt
   * (Q105): nothing is revealed before the attempt is stored, and only to that friend.
   */
  async myRecap(publicId: string, viewerId: string): Promise<RecapItemDto[]> {
    const quiz = await this.prisma.quiz.findUnique({
      where: { publicId },
      include: authorQuizInclude,
    });
    if (!quiz || quiz.status !== 'published') throw quizNotFound();
    const answer = await this.prisma.quizAnswer.findUnique({
      where: { quizId_userId: { quizId: quiz.id, userId: viewerId } },
    });
    if (!answer) {
      throw new ForbiddenException({
        code: 'RECAP_AFTER_ANSWER',
        message: 'Answer the test first',
      });
    }
    return quiz.questions.map((q, i) => ({
      position: q.position,
      text: personalize(q.question.text, quiz.author.displayName),
      options: q.question.options as unknown as QuestionOptionDto[],
      authorChoice: q.authorChoice ?? -1,
      myChoice: answer.choices[i] ?? -1,
      hit: q.authorChoice !== null && answer.choices[i] === q.authorChoice,
    }));
  }

  /** Podium + full ranking (TZ 4.1): by score, ties by who answered first (Q3). */
  async leaderboard(publicId: string, viewerId: string | undefined): Promise<LeaderboardDto> {
    const quiz = await this.prisma.quiz.findUnique({ where: { publicId } });
    if (!quiz || quiz.status !== 'published') throw quizNotFound();
    const rows = await this.prisma.quizAnswer.findMany({
      where: { quizId: quiz.id },
      orderBy: [{ score: 'desc' }, { createdAt: 'asc' }],
      take: LEADERBOARD_LIMIT,
      select: { userId: true, score: true, user: { select: { displayName: true } } },
    });
    const entries = rows.map((r, i) => ({
      rank: i + 1,
      displayName: r.user.displayName,
      score: r.score,
      isMe: r.userId === viewerId,
    }));
    if (viewerId && !entries.some((e) => e.isMe)) {
      const mine = await this.prisma.quizAnswer.findUnique({
        where: { quizId_userId: { quizId: quiz.id, userId: viewerId } },
        include: { user: { select: { displayName: true } } },
      });
      if (mine) {
        entries.push({
          rank: await this.rankOf(this.prisma, quiz.id, mine.score, mine.createdAt),
          displayName: mine.user.displayName,
          score: mine.score,
          isMe: true,
        });
      }
    }
    return { total: quiz.friendsAnswered, questionCount: quiz.questionCount, entries };
  }

  // ------------------------------------------------------------------ internals

  /** Age group and terms consent are asked before creating own content (Q31, Q32), never before answering. */
  /**
   * TZ 7.5: many answers to one quiz from one device require Telegram sign-in.
   * The first answers are never blocked; only the (limit+1)-th and later ones.
   */
  private async assertDeviceAllowed(
    tx: Tx,
    quizId: string,
    userId: string,
    deviceId: string | undefined,
  ): Promise<void> {
    if (!deviceId) return;
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { isTelegramVerified: true },
    });
    if (user.isTelegramVerified) return;
    const limit = await this.settings.get('fraud.device_answers_per_quiz');
    const used = await tx.quizAnswer.count({ where: { quizId, deviceId } });
    if (used >= limit) {
      throw new ForbiddenException({
        code: 'TELEGRAM_REQUIRED',
        message: 'Connect Telegram to answer again from this device',
      });
    }
  }

  private async assertCanCreate(userId: string, ageGroup: string | null): Promise<void> {
    if (!ageGroup) {
      throw new ConflictException({
        code: 'AGE_GROUP_REQUIRED',
        message: 'Choose your age group first',
      });
    }
    const consent = await this.prisma.userConsent.findFirst({
      where: { userId, kind: 'terms' },
      orderBy: { createdAt: 'desc' },
      select: { granted: true },
    });
    if (!consent?.granted) {
      throw new ConflictException({ code: 'CONSENT_REQUIRED', message: 'Accept the terms first' });
    }
  }

  private async activeSeason(): Promise<{ id: string } | null> {
    const now = new Date();
    return this.prisma.season.findFirst({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { startsAt: 'desc' },
      select: { id: true },
    });
  }

  /** Active questions in the quiz language: daily ones plus those of the active season. */
  private async candidates(lang: string, seasonId: string | null): Promise<CandidateQuestion[]> {
    const rows = await this.prisma.bizQuestion.findMany({
      where: {
        lang,
        status: 'active',
        OR: [{ seasonId: null }, ...(seasonId ? [{ seasonId }] : [])],
      },
      select: { id: true, section: true, seasonId: true },
    });
    return rows.map((r) => ({ id: r.id, section: r.seasonId ? 'seasonal' : r.section }));
  }

  private async findOwned(
    db: Tx | PrismaService,
    userId: string,
    publicId: string,
  ): Promise<AuthorQuizRow> {
    const quiz = await db.quiz.findUnique({ where: { publicId }, include: authorQuizInclude });
    if (!quiz || quiz.authorId !== userId || quiz.status === 'deleted') throw quizNotFound();
    return quiz;
  }

  private async lockQuiz(tx: Tx, quizId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM quizzes WHERE id = ${quizId}::uuid FOR UPDATE`;
  }

  private async rankOf(
    db: Tx | PrismaService,
    quizId: string,
    score: number,
    createdAt: Date,
  ): Promise<number> {
    const ahead = await db.quizAnswer.count({
      where: {
        quizId,
        OR: [{ score: { gt: score } }, { score, createdAt: { lt: createdAt } }],
      },
    });
    return ahead + 1;
  }

  private toAuthorDto(quiz: AuthorQuizRow): AuthorQuizDto {
    return {
      publicId: quiz.publicId,
      status: quiz.status,
      lang: quiz.lang,
      questionCount: quiz.questionCount,
      seasonCode: quiz.season?.code ?? null,
      questions: quiz.questions.map((q) => ({
        position: q.position,
        section: q.question.section,
        text: personalize(q.question.text, quiz.author.displayName),
        options: q.question.options as unknown as QuestionOptionDto[],
        authorChoice: q.authorChoice,
      })),
      progress: progressFor(quiz.friendsAnswered),
      publishedAt: quiz.publishedAt?.toISOString() ?? null,
    };
  }

  /**
   * Guest → Telegram merge (TZ 3.1, Q8): quizzes move to the surviving profile. If both profiles
   * answered the same quiz, the better attempt stays; an answer to one's own quiz is dropped.
   */
  private async mergeUsers(tx: Tx, from: string, to: string): Promise<Record<string, number>> {
    const quizzes = await tx.quiz.updateMany({ where: { authorId: from }, data: { authorId: to } });

    const fromAnswers = await tx.quizAnswer.findMany({
      where: { userId: from },
      select: { id: true, quizId: true, score: true, quiz: { select: { authorId: true } } },
    });
    let moved = 0;
    let dropped = 0;
    for (const answer of fromAnswers) {
      const other = await tx.quizAnswer.findUnique({
        where: { quizId_userId: { quizId: answer.quizId, userId: to } },
        select: { id: true, score: true },
      });
      const ownQuiz = answer.quiz.authorId === to;
      if (ownQuiz || other) {
        const loser = !ownQuiz && other && answer.score > other.score ? other.id : answer.id;
        await tx.quizAnswer.delete({ where: { id: loser } });
        await tx.quiz.update({
          where: { id: answer.quizId },
          data: { friendsAnswered: { decrement: 1 } },
        });
        dropped++;
        if (loser === answer.id) continue;
      }
      await tx.quizAnswer.update({ where: { id: answer.id }, data: { userId: to } });
      moved++;
    }
    return { quizzes: quizzes.count, answersMoved: moved, answersDropped: dropped };
  }
}
