import {
  BadRequestException,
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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { AuthGuard, CurrentUser } from '../../common/auth/auth.guard';
import { type AuthUser } from '../../common/request';
import { PrismaService } from '../../prisma/prisma.service';
import { ADMIN_TOTP_HEADER } from './admin.constants';
import { AdminAuthService } from './admin-auth.service';
import { AdminGuard, CurrentAdmin, Permissions } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';

const SETTABLE_STATUSES = ['active', 'restricted', 'suspicious', 'blocked'] as const;
type SettableStatus = (typeof SETTABLE_STATUSES)[number];

class UserSearchDto {
  @IsOptional() @IsString() @MaxLength(64) q?: string;
  @IsOptional()
  @IsIn([...SETTABLE_STATUSES, 'deletion_requested', 'merged', 'inactive', 'bot_unreachable'])
  status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

class SetUserStatusDto {
  @IsIn(SETTABLE_STATUSES) status!: SettableStatus;
  @IsString() @MinLength(3) @MaxLength(256) reason!: string;
}

class RestrictDto {
  @IsIn(['letters']) kind!: 'letters';
  @IsString() @MinLength(3) @MaxLength(256) reason!: string;
  @IsOptional() @IsInt() @Min(1) @Max(365) days?: number;
}

class ResolveRequestDto {
  @IsIn(['done', 'rejected']) action!: 'done' | 'rejected';
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class DataRequestListDto {
  @IsOptional() @IsIn(['open', 'done', 'rejected']) status?: 'open' | 'done' | 'rejected';
}

/** Users, restrictions and data requests (TZ 8.2.2). Personal data is visible only here. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminUsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AdminAuthService,
  ) {}

  private async reauth(req: AdminRequest, admin: AdminPrincipal): Promise<void> {
    const header = req.headers[ADMIN_TOTP_HEADER];
    await this.auth.confirmTotp(admin.id, typeof header === 'string' ? header.trim() : undefined);
  }

  @Get('users')
  @Permissions('users.read')
  async search(@Query() q: UserSearchDto) {
    const term = q.q?.trim();
    const numeric = term && /^\d{1,15}$/.test(term) ? BigInt(term) : undefined;
    const users = await this.prisma.user.findMany({
      where: {
        status: q.status as never,
        ...(term
          ? {
              OR: [
                { publicId: term },
                { displayName: { contains: term, mode: 'insensitive' } },
                {
                  telegramIdentity: {
                    username: { contains: term.replace(/^@/, ''), mode: 'insensitive' },
                  },
                },
                ...(numeric !== undefined ? [{ telegramIdentity: { telegramId: numeric } }] : []),
              ],
            }
          : {}),
      },
      select: {
        id: true,
        publicId: true,
        displayName: true,
        status: true,
        lang: true,
        ageGroup: true,
        isTelegramVerified: true,
        createdAt: true,
        lastActiveAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit ?? 25,
    });
    return users;
  }

  @Get('users/:id')
  @Permissions('users.read')
  async card(@Param('id', ParseUUIDPipe) id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        telegramIdentity: true,
        statusHistory: { orderBy: { createdAt: 'desc' }, take: 20 },
        restrictions: { orderBy: { createdAt: 'desc' }, take: 20 },
        dataRequests: { orderBy: { createdAt: 'desc' }, take: 10 },
        _count: {
          select: {
            quizzes: true,
            quizAnswers: true,
            lettersWritten: true,
            reports: true,
            devices: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    const authored = await this.prisma.letter.findMany({
      where: { authorId: id },
      select: { id: true },
    });
    const reportsAgainst = await this.prisma.report.count({
      where: { targetType: 'letter', targetId: { in: authored.map((l) => l.id) } },
    });
    const tg = user.telegramIdentity;
    return {
      id: user.id,
      publicId: user.publicId,
      displayName: user.displayName,
      status: user.status,
      lang: user.lang,
      regionCode: user.regionCode,
      ageGroup: user.ageGroup,
      isTelegramVerified: user.isTelegramVerified,
      signupSrc: user.signupSrc,
      createdAt: user.createdAt,
      lastActiveAt: user.lastActiveAt,
      telegram: tg
        ? {
            id: tg.telegramId.toString(),
            username: tg.username,
            botStarted: tg.botStartedAt !== null,
            botBlocked: tg.botBlockedAt !== null,
          }
        : null,
      counts: { ...user._count, reportsAgainst },
      statusHistory: user.statusHistory,
      restrictions: user.restrictions,
      dataRequests: user.dataRequests,
    };
  }

  @Put('users/:id/status')
  @Permissions('users.write')
  async setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserStatusDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    if (user.status === 'merged') {
      throw new BadRequestException({
        code: 'USER_MERGED',
        message: 'A merged profile cannot be changed',
      });
    }
    if (dto.status === 'blocked') await this.reauth(req, admin); // blocking is a critical action
    if (user.status === dto.status) return { ok: true };

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status: dto.status } });
      await tx.userStatusHistory.create({
        data: {
          userId: id,
          fromStatus: user.status,
          toStatus: dto.status,
          reason: dto.reason,
          actorAdminId: admin.id,
        },
      });
      if (dto.status === 'blocked') {
        await tx.userSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      await this.audit.record(
        req,
        {
          action: 'user.status',
          targetType: 'user',
          targetId: id,
          before: { status: user.status },
          after: { status: dto.status, reason: dto.reason },
        },
        tx,
      );
    });
    return { ok: true };
  }

  @Post('users/:id/restrictions')
  @HttpCode(201)
  @Permissions('users.write')
  async restrict(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestrictDto,
    @Req() req: AdminRequest,
  ) {
    if (!(await this.prisma.user.findUnique({ where: { id }, select: { id: true } }))) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    }
    const restriction = await this.prisma.userRestriction.create({
      data: {
        userId: id,
        kind: dto.kind,
        reason: dto.reason,
        expiresAt: dto.days ? new Date(Date.now() + dto.days * 86_400_000) : null,
      },
    });
    await this.audit.record(req, {
      action: 'user.restrict',
      targetType: 'user',
      targetId: id,
      after: { kind: dto.kind, days: dto.days ?? null, reason: dto.reason },
    });
    return { id: restriction.id };
  }

  @Delete('users/:id/restrictions/:restrictionId')
  @HttpCode(204)
  @Permissions('users.write')
  async lift(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('restrictionId', ParseUUIDPipe) restrictionId: string,
    @Req() req: AdminRequest,
  ): Promise<void> {
    const done = await this.prisma.userRestriction.updateMany({
      where: { id: restrictionId, userId: id, liftedAt: null },
      data: { liftedAt: new Date() },
    });
    if (done.count === 0) {
      throw new NotFoundException({
        code: 'RESTRICTION_NOT_FOUND',
        message: 'Restriction not found',
      });
    }
    await this.audit.record(req, {
      action: 'user.restriction_lifted',
      targetType: 'user',
      targetId: id,
      before: { restrictionId },
    });
  }

  // ------------------------------------------------------------------ export and deletion requests

  @Get('data-requests')
  @Permissions('users.data_requests')
  async dataRequests(@Query() q: DataRequestListDto) {
    return this.prisma.dataRequest.findMany({
      where: { status: q.status },
      include: { user: { select: { publicId: true, displayName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /** The export a person is entitled to: their profile and the content they created. */
  @Get('data-requests/:id/export')
  @Permissions('users.data_requests')
  async exportData(@Param('id', ParseUUIDPipe) id: string, @Req() req: AdminRequest) {
    const request = await this.prisma.dataRequest.findUnique({ where: { id } });
    if (!request)
      throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    const userId = request.userId;
    const [user, quizzes, answers, letters, consents] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        include: { telegramIdentity: true },
      }),
      this.prisma.quiz.findMany({
        where: { authorId: userId },
        select: { publicId: true, status: true, questionCount: true, createdAt: true },
      }),
      this.prisma.quizAnswer.count({ where: { userId } }),
      this.prisma.letter.findMany({
        where: { authorId: userId },
        select: { body: true, anonymous: true, status: true, createdAt: true },
      }),
      this.prisma.userConsent.findMany({
        where: { userId },
        select: { kind: true, version: true, granted: true, createdAt: true },
      }),
    ]);
    await this.audit.record(req, {
      action: 'data_request.export',
      targetType: 'user',
      targetId: userId,
    });
    return {
      generatedAt: new Date().toISOString(),
      profile: {
        publicId: user.publicId,
        displayName: user.displayName,
        lang: user.lang,
        regionCode: user.regionCode,
        ageGroup: user.ageGroup,
        createdAt: user.createdAt,
        telegramUsername: user.telegramIdentity?.username ?? null,
      },
      quizzes,
      quizAnswersGiven: answers,
      lettersWritten: letters,
      consents,
    };
  }

  @Post('data-requests/:id/resolve')
  @Permissions('users.data_requests')
  async resolve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveRequestDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const request = await this.prisma.dataRequest.findUnique({ where: { id } });
    if (!request)
      throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
    if (request.status !== 'open') {
      throw new BadRequestException({ code: 'REQUEST_CLOSED', message: 'Already handled' });
    }
    const erase = request.kind === 'delete' && dto.action === 'done';
    if (erase) await this.reauth(req, admin); // erasing a profile is irreversible

    await this.prisma.$transaction(async (tx) => {
      if (erase) {
        // TODO(TZ 10.1): the lawyer decides how long legal journals (consents, finance) are kept; they stay.
        await tx.user.update({
          where: { id: request.userId },
          data: {
            displayName: 'Deleted user',
            avatarUrl: null,
            regionCode: null,
            status: 'deletion_requested',
          },
        });
        await tx.telegramIdentity.deleteMany({ where: { userId: request.userId } });
        await tx.guestIdentity.deleteMany({ where: { userId: request.userId } });
        await tx.userSession.updateMany({
          where: { userId: request.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.letter.updateMany({
          where: { authorId: request.userId },
          data: { status: 'removed' },
        });
        await tx.quiz.updateMany({
          where: { authorId: request.userId, status: { not: 'deleted' } },
          data: { status: 'deleted' },
        });
      }
      await tx.dataRequest.update({
        where: { id },
        data: { status: dto.action, note: dto.note, handledBy: admin.id, handledAt: new Date() },
      });
      await this.audit.record(
        req,
        {
          action: 'data_request.resolve',
          targetType: 'user',
          targetId: request.userId,
          before: { status: 'open', kind: request.kind },
          after: { status: dto.action, erased: erase },
        },
        tx,
      );
    });
    return { ok: true };
  }
}

class CreateDataRequestDto {
  @IsIn(['export', 'delete']) kind!: 'export' | 'delete';
}

/** What a signed-in person can do themselves: ask for their data or its deletion. */
@ApiTags('users')
@UseGuards(AuthGuard)
@Controller('me/data-requests')
export class MyDataRequestsController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @HttpCode(201)
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateDataRequestDto) {
    const open = await this.prisma.dataRequest.findFirst({
      where: { userId: user.id, kind: dto.kind, status: 'open' },
    });
    if (open) return { id: open.id, status: open.status };
    const created = await this.prisma.dataRequest.create({
      data: { userId: user.id, kind: dto.kind },
    });
    return { id: created.id, status: created.status };
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.prisma.dataRequest.findMany({
      where: { userId: user.id },
      select: { id: true, kind: true, status: true, createdAt: true, handledAt: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }
}
