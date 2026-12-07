import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { ModerationService } from '../moderation/moderation.service';
import { WordFilterService } from '../moderation/word-filter.service';
import { ADMIN_TOTP_HEADER } from './admin.constants';
import { AdminAuthService } from './admin-auth.service';
import { AdminGuard, CurrentAdmin, Permissions } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';

const DECISIONS = ['keep', 'hide', 'restrict_author', 'block_author'] as const;

class DecideDto {
  @IsIn(DECISIONS) decision!: (typeof DECISIONS)[number];
  @IsString() @MinLength(3) @MaxLength(256) reason!: string;
}

class WordDto {
  @IsString() @MinLength(2) @MaxLength(64) term!: string;
  @IsIn(['stem', 'word']) kind!: 'stem' | 'word';
}

class WordActiveDto {
  @IsBoolean() active!: boolean;
}

class QuizTargetDto {
  @IsString() @MinLength(3) @MaxLength(256) reason!: string;
  @IsOptional() @IsIn(['hide', 'restore']) action?: 'hide' | 'restore';
}

/** Report queue, decisions and filter dictionaries (TZ 7.1, 8.2.9). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminModerationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moderation: ModerationService,
    private readonly words: WordFilterService,
    private readonly audit: AuditService,
    private readonly auth: AdminAuthService,
  ) {}

  @Get('moderation/queue')
  @Permissions('moderation.read')
  async queue() {
    const items = await this.moderation.queue(100);
    const authors = await this.prisma.user.findMany({
      where: { id: { in: items.map((i) => i.authorId) } },
      select: { id: true, publicId: true, displayName: true },
    });
    const byId = new Map(authors.map((a) => [a.id, a]));
    return items.map((i) => ({
      id: i.id,
      body: i.body,
      status: i.status,
      risk: i.risk,
      reports: i.reports,
      createdAt: i.createdAt,
      author: byId.get(i.authorId) ?? null,
    }));
  }

  @Get('moderation/hidden-quizzes')
  @Permissions('moderation.read')
  async hiddenQuizzes() {
    const quizzes = await this.prisma.quiz.findMany({
      where: { status: 'hidden' },
      select: {
        publicId: true,
        createdAt: true,
        author: { select: { publicId: true, displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return quizzes;
  }

  @Post('moderation/letters/:id/decide')
  @Permissions('moderation.write')
  async decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    if (dto.decision === 'block_author') {
      const header = req.headers[ADMIN_TOTP_HEADER];
      await this.auth.confirmTotp(admin.id, typeof header === 'string' ? header.trim() : undefined);
    }
    // ModerationService writes its own before/after into moderation_actions; the audit log points at it.
    await this.moderation.decideLetter(id, dto.decision, dto.reason, admin.id);
    await this.audit.record(req, {
      action: 'moderation.letter_decision',
      targetType: 'letter',
      targetId: id,
      after: { decision: dto.decision, reason: dto.reason },
    });
    return { ok: true };
  }

  @Post('moderation/quizzes/:publicId/decide')
  @Permissions('moderation.write')
  async decideQuiz(
    @Param('publicId') publicId: string,
    @Body() dto: QuizTargetDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const quiz = await this.prisma.quiz.findUnique({ where: { publicId } });
    if (!quiz) throw new NotFoundException({ code: 'QUIZ_NOT_FOUND', message: 'Quiz not found' });
    const action = dto.action ?? 'hide';
    await this.prisma.$transaction(async (tx) => {
      if (action === 'hide') {
        await this.moderation.hideTarget(
          tx,
          'quiz',
          publicId,
          'moderator_hide',
          dto.reason,
          admin.id,
        );
      } else if (quiz.status === 'hidden') {
        await tx.quiz.update({ where: { id: quiz.id }, data: { status: 'published' } });
        await this.moderation.log(tx, {
          actorAdminId: admin.id,
          targetType: 'quiz',
          targetId: publicId,
          action: 'moderator_restore',
          reason: dto.reason,
          before: { status: 'hidden' },
          after: { status: 'published' },
        });
      }
    });
    await this.audit.record(req, {
      action: `moderation.quiz_${action}`,
      targetType: 'quiz',
      targetId: publicId,
      before: { status: quiz.status },
      after: { reason: dto.reason },
    });
    return { ok: true };
  }

  @Get('word-filters')
  @Permissions('moderation.read')
  list() {
    return this.prisma.wordFilter.findMany({ orderBy: { createdAt: 'desc' } });
  }

  @Post('word-filters')
  @HttpCode(201)
  @Permissions('moderation.write')
  async add(@Body() dto: WordDto, @Req() req: AdminRequest) {
    const term = dto.term.trim().toLowerCase();
    const row = await this.prisma.wordFilter.create({ data: { term, kind: dto.kind } });
    this.words.invalidate();
    await this.audit.record(req, {
      action: 'word_filter.add',
      targetType: 'word_filter',
      targetId: row.id,
      after: { term, kind: dto.kind },
    });
    return { id: row.id };
  }

  @Put('word-filters/:id')
  @Permissions('moderation.write')
  async toggle(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WordActiveDto,
    @Req() req: AdminRequest,
  ) {
    const row = await this.prisma.wordFilter.findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ code: 'FILTER_NOT_FOUND', message: 'Term not found' });
    await this.prisma.wordFilter.update({ where: { id }, data: { active: dto.active } });
    this.words.invalidate();
    await this.audit.record(req, {
      action: 'word_filter.toggle',
      targetType: 'word_filter',
      targetId: id,
      before: { active: row.active },
      after: { active: dto.active },
    });
    return { ok: true };
  }

  @Delete('word-filters/:id')
  @HttpCode(204)
  @Permissions('moderation.write')
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest): Promise<void> {
    const row = await this.prisma.wordFilter.findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ code: 'FILTER_NOT_FOUND', message: 'Term not found' });
    await this.prisma.wordFilter.delete({ where: { id } });
    this.words.invalidate();
    await this.audit.record(req, {
      action: 'word_filter.delete',
      targetType: 'word_filter',
      targetId: id,
      before: { term: row.term, kind: row.kind },
    });
  }
}
