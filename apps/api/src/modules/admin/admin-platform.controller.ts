import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LOCALES } from '@davra/shared';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AdminGuard, CurrentAdmin, Permissions } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';

class SettingValueDto {
  @IsDefined() value!: unknown;
}

class TranslationDto {
  @IsIn(LOCALES) lang!: string;
  @Matches(/^[A-Za-z0-9_.-]{1,160}$/) key!: string;
  @IsString() @MaxLength(2000) value!: string;
}

class TranslationKeyDto {
  @IsIn(LOCALES) lang!: string;
  @Matches(/^[A-Za-z0-9_.-]{1,160}$/) key!: string;
}

class TranslationQueryDto {
  @IsOptional() @IsIn(LOCALES) lang?: string;
}

class DashboardQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) days?: number;
  @IsOptional() @IsIn(LOCALES) lang?: string;
}

const DAY = 86_400_000;

/** Dashboard, platform settings and the translations editor (TZ 8.2.1, 8.2.12, 9.6). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminPlatformController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Aggregates only: no personal data, so the Analyst role can read it. */
  @Get('dashboard')
  @Permissions('dashboard.read')
  async dashboard(@Query() q: DashboardQueryDto) {
    const now = Date.now();
    const days = q.days ?? 7;
    const since = new Date(now - days * DAY);
    const langWhere = q.lang ? { lang: q.lang } : {};
    const active = (d: number) =>
      this.prisma.user.count({
        where: { ...langWhere, lastActiveAt: { gte: new Date(now - d * DAY) } },
      });

    const [
      total,
      created,
      telegram,
      dau,
      wau,
      mau,
      referred,
      sources,
      quizzes,
      answers,
      letters,
      heldLetters,
      hiddenQuizzes,
      reports,
    ] = await Promise.all([
      this.prisma.user.count({ where: langWhere }),
      this.prisma.user.count({ where: { ...langWhere, createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { ...langWhere, isTelegramVerified: true } }),
      active(1),
      active(7),
      active(30),
      this.prisma.user.count({
        where: { ...langWhere, createdAt: { gte: since }, signupRefUserId: { not: null } },
      }),
      this.prisma.user.groupBy({
        by: ['signupSrc'],
        where: { ...langWhere, createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.quiz.count({ where: { status: 'published', publishedAt: { gte: since } } }),
      this.prisma.quizAnswer.count({ where: { createdAt: { gte: since } } }),
      this.prisma.letter.count({ where: { createdAt: { gte: since } } }),
      this.prisma.letter.count({ where: { status: 'held' } }),
      this.prisma.quiz.count({ where: { status: 'hidden' } }),
      this.prisma.report.count({ where: { createdAt: { gte: new Date(now - 7 * DAY) } } }),
    ]);

    return {
      periodDays: days,
      users: {
        total,
        new: created,
        dau,
        wau,
        mau,
        telegramShare: total === 0 ? 0 : telegram / total,
        webShare: total === 0 ? 0 : (total - telegram) / total,
        referredShare: created === 0 ? 0 : referred / created,
      },
      sources: sources
        .map((s) => ({ source: s.signupSrc ?? 'direct', users: s._count._all }))
        .sort((a, b) => b.users - a.users),
      activity: { quizzesPublished: quizzes, answers, letters },
      moderation: { heldLetters, hiddenQuizzes, reportsLast7Days: reports },
    };
  }

  // ------------------------------------------------------------------ settings

  @Get('settings')
  @Permissions('settings.read')
  list() {
    return this.settings.list();
  }

  @Put('settings/:key')
  @Permissions('settings.write')
  async set(
    @Param('key') key: string,
    @Body() dto: SettingValueDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    const value = this.settings.parse(key, dto.value);
    const before = (await this.settings.list()).find((s) => s.key === key)?.value;
    await this.settings.set(key, value, admin.id);
    await this.audit.record(req, {
      action: 'setting.update',
      targetType: 'setting',
      targetId: key,
      before,
      after: value,
    });
    return { ok: true };
  }

  // ------------------------------------------------------------------ translations

  @Get('translations')
  @Permissions('settings.read')
  translations(@Query() q: TranslationQueryDto) {
    return this.prisma.translation.findMany({
      where: { lang: q.lang },
      orderBy: [{ lang: 'asc' }, { key: 'asc' }],
      take: 2000,
    });
  }

  @Put('translations')
  @Permissions('translations.write')
  async upsertTranslation(
    @Body() dto: TranslationDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    if (dto.value.trim() === '') {
      throw new BadRequestException({
        code: 'TRANSLATION_EMPTY',
        message: 'Use delete to go back to the default',
      });
    }
    const before = await this.prisma.translation.findUnique({
      where: { lang_key: { lang: dto.lang, key: dto.key } },
    });
    await this.prisma.translation.upsert({
      where: { lang_key: { lang: dto.lang, key: dto.key } },
      create: { lang: dto.lang, key: dto.key, value: dto.value, updatedBy: admin.id },
      update: { value: dto.value, updatedBy: admin.id },
    });
    await this.audit.record(req, {
      action: 'translation.upsert',
      targetType: 'translation',
      targetId: `${dto.lang}:${dto.key}`,
      before: before?.value ?? null,
      after: dto.value,
    });
    return { ok: true };
  }

  @Delete('translations')
  @HttpCode(204)
  @Permissions('translations.write')
  async removeTranslation(@Body() dto: TranslationKeyDto, @Req() req: AdminRequest): Promise<void> {
    const before = await this.prisma.translation.findUnique({
      where: { lang_key: { lang: dto.lang, key: dto.key } },
    });
    await this.prisma.translation.deleteMany({ where: { lang: dto.lang, key: dto.key } });
    await this.audit.record(req, {
      action: 'translation.reset',
      targetType: 'translation',
      targetId: `${dto.lang}:${dto.key}`,
      before: before?.value ?? null,
    });
  }
}

/** Public: the web app merges these overrides over its JSON dictionaries (Q11). */
@ApiTags('i18n')
@Controller('i18n')
export class I18nController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':lang')
  @Header('Cache-Control', 'public, max-age=30')
  async overrides(@Param('lang') lang: string): Promise<Record<string, string>> {
    if (!(LOCALES as readonly string[]).includes(lang)) return {};
    const rows = await this.prisma.translation.findMany({
      where: { lang },
      select: { key: true, value: true },
    });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
}
