import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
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
import { randomUUID } from 'node:crypto';
import { LOCALES } from '@davra/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Prisma } from '../../generated/prisma/client';
import { HERO_GAMES, parseNames, parseSkin } from '../seasons/season-rules';
import { PrismaService } from '../../prisma/prisma.service';
import { GAME_CODES, type GameCode } from '../settings/settings.registry';
import { SettingsService } from '../settings/settings.service';
import { AdminGuard, CurrentAdmin, Permissions } from './admin.guard';
import { type AdminPrincipal, type AdminRequest } from './admin.types';
import { AuditService } from './audit.service';
import { parseCsv, toCsv } from './csv';

const STATUSES = ['active', 'retired', 'draft'] as const;

class OptionDto {
  @IsString() @MinLength(1) @MaxLength(8) emoji!: string;
  @IsString() @MinLength(1) @MaxLength(40) label!: string;
}

class TranslationDto {
  @IsIn(LOCALES) lang!: string;
  @IsString() @MinLength(3) @MaxLength(200) text!: string;
  @IsArray()
  @ArrayMinSize(4)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options!: OptionDto[];
}

class CreateQuestionDto {
  @IsString() @MinLength(1) @MaxLength(32) section!: string;
  @IsOptional() @IsString() @MaxLength(64) seasonCode?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => TranslationDto)
  translations!: TranslationDto[];
}

class UpdateQuestionDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(200) text?: string;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(4)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  options?: OptionDto[];
  @IsOptional() @IsIn(STATUSES) status?: (typeof STATUSES)[number];
}

class QuestionQueryDto {
  @IsOptional() @IsIn(LOCALES) lang?: string;
  @IsOptional() @IsIn(STATUSES) status?: (typeof STATUSES)[number];
  @IsOptional() @IsString() @MaxLength(32) section?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset?: number;
}

class ImportDto {
  @IsString() @MaxLength(2_000_000) csv!: string;
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

class SeasonDto {
  @Matches(/^[a-z0-9_]{3,64}$/) code!: string;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
  /** `{ uz, ru, en }` */
  @IsOptional() @IsObject() names?: Record<string, string>;
  /** `{ from, to, accent, elements[] }` */
  @IsOptional() @IsObject() skin?: Record<string, unknown>;
  @IsOptional() @IsIn(HERO_GAMES) heroGame?: string;
  @IsOptional() @IsBoolean() enabled?: boolean;
}

/** Validated presentation fields of a season; throws when a given one is malformed. */
function seasonPresentation(dto: SeasonDto) {
  const names = dto.names === undefined ? {} : parseNames(dto.names);
  const skin = dto.skin === undefined ? null : parseSkin(dto.skin);
  if (names === null || (dto.skin !== undefined && skin === null)) {
    throw new BadRequestException({
      code: 'SEASON_PRESENTATION',
      message: 'Names need uz, ru and en; a skin needs 3 colours and 1-12 elements',
    });
  }
  return {
    names: names as Prisma.InputJsonObject,
    skin: skin === null ? Prisma.JsonNull : (skin as unknown as Prisma.InputJsonObject),
    heroGame: dto.heroGame ?? null,
    enabled: dto.enabled ?? true,
  };
}

class GameDto {
  @IsBoolean() enabled!: boolean;
  @IsInt() @Min(0) @Max(10_000) xpReward!: number;
  @IsInt() @Min(0) @Max(1_000) attemptLimit!: number;
  @IsInt() @Min(0) @Max(3_600) durationSec!: number;
}

const CSV_HEADER = [
  'group_key',
  'lang',
  'section',
  'season',
  'status',
  'text',
  'o1_emoji',
  'o1_label',
  'o2_emoji',
  'o2_label',
  'o3_emoji',
  'o3_label',
  'o4_emoji',
  'o4_label',
];

interface ImportError {
  line: number;
  reason: string;
}

/** Question bank, seasons and game switches (TZ 8.2.3, 13.2.1). */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin')
export class AdminContentController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  private async seasonId(code: string | undefined): Promise<string | null> {
    if (!code) return null;
    const season = await this.prisma.season.findUnique({ where: { code } });
    if (!season)
      throw new BadRequestException({ code: 'SEASON_UNKNOWN', message: 'Unknown season' });
    return season.id;
  }

  // ------------------------------------------------------------------ questions

  @Get('questions')
  @Permissions('content.read')
  async questions(@Query() q: QuestionQueryDto) {
    const where: Prisma.BizQuestionWhereInput = {
      lang: q.lang,
      status: q.status,
      section: q.section,
      text: q.q ? { contains: q.q, mode: 'insensitive' } : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.bizQuestion.findMany({
        where,
        include: { season: { select: { code: true } } },
        orderBy: [{ groupKey: 'asc' }, { lang: 'asc' }],
        take: q.limit ?? 50,
        skip: q.offset ?? 0,
      }),
      this.prisma.bizQuestion.count({ where }),
    ]);
    return {
      total,
      items: items.map((i) => ({
        id: i.id,
        groupKey: i.groupKey,
        lang: i.lang,
        section: i.section,
        season: i.season?.code ?? null,
        text: i.text,
        options: i.options,
        status: i.status,
        friendAnswers: i.friendAnswers,
        friendCorrect: i.friendCorrect,
        retiredReason: i.retiredReason,
      })),
    };
  }

  @Post('questions')
  @HttpCode(201)
  @Permissions('content.write')
  async createQuestion(@Body() dto: CreateQuestionDto, @Req() req: AdminRequest) {
    if (new Set(dto.translations.map((t) => t.lang)).size !== dto.translations.length) {
      throw new BadRequestException({ code: 'LANG_DUPLICATE', message: 'One text per language' });
    }
    const seasonId = await this.seasonId(dto.seasonCode);
    const groupKey = `q_${randomUUID().slice(0, 8)}`;
    await this.prisma.bizQuestion.createMany({
      data: dto.translations.map((t) => ({
        groupKey,
        lang: t.lang,
        section: dto.section,
        seasonId,
        text: t.text,
        options: t.options as unknown as Prisma.InputJsonValue,
      })),
    });
    await this.audit.record(req, {
      action: 'question.create',
      targetType: 'question',
      targetId: groupKey,
      after: {
        section: dto.section,
        season: dto.seasonCode ?? null,
        langs: dto.translations.map((t) => t.lang),
      },
    });
    return { groupKey };
  }

  @Put('questions/:id')
  @Permissions('content.write')
  async updateQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuestionDto,
    @Req() req: AdminRequest,
  ) {
    const row = await this.prisma.bizQuestion.findUnique({ where: { id } });
    if (!row)
      throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'Question not found' });
    const retiring = dto.status === 'retired' && row.status !== 'retired';
    await this.prisma.bizQuestion.update({
      where: { id },
      data: {
        text: dto.text,
        options: dto.options as unknown as Prisma.InputJsonValue | undefined,
        status: dto.status,
        ...(retiring ? { retiredAt: new Date(), retiredReason: 'admin' } : {}),
        ...(dto.status === 'active' ? { retiredAt: null, retiredReason: null } : {}),
      },
    });
    await this.audit.record(req, {
      action: 'question.update',
      targetType: 'question',
      targetId: id,
      before: { text: row.text, options: row.options, status: row.status },
      after: {
        text: dto.text ?? row.text,
        options: dto.options ?? row.options,
        status: dto.status ?? row.status,
      },
    });
    return { ok: true };
  }

  @Get('questions-export.csv')
  @Permissions('content.read')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="questions.csv"')
  async exportQuestions(@Query() q: QuestionQueryDto): Promise<string> {
    const rows = await this.prisma.bizQuestion.findMany({
      where: { lang: q.lang, status: q.status, section: q.section },
      include: { season: { select: { code: true } } },
      orderBy: [{ groupKey: 'asc' }, { lang: 'asc' }],
    });
    return toCsv([
      CSV_HEADER,
      ...rows.map((r) => {
        const options = r.options as { emoji: string; label: string }[];
        return [
          r.groupKey,
          r.lang,
          r.section,
          r.season?.code ?? '',
          r.status,
          r.text,
          ...[0, 1, 2, 3].flatMap((i) => [options[i]?.emoji, options[i]?.label]),
        ];
      }),
    ]);
  }

  /** Upserts by (group_key, lang). Every line is validated; `dryRun` reports without writing. */
  @Post('questions/import')
  @Permissions('content.write')
  async importQuestions(@Body() dto: ImportDto, @Req() req: AdminRequest) {
    const table = parseCsv(dto.csv);
    const header = table[0]?.map((h) => h.trim().toLowerCase());
    if (!header || CSV_HEADER.some((h) => !header.includes(h))) {
      throw new BadRequestException({
        code: 'CSV_HEADER',
        message: `Header must contain: ${CSV_HEADER.join(',')}`,
      });
    }
    if (table.length - 1 > 5000) {
      throw new BadRequestException({
        code: 'CSV_TOO_LARGE',
        message: 'At most 5000 rows per import',
      });
    }
    const col = (row: string[], name: string) => (row[header.indexOf(name)] ?? '').trim();
    const seasons = new Map((await this.prisma.season.findMany()).map((s) => [s.code, s.id]));
    const errors: ImportError[] = [];
    const valid: Prisma.BizQuestionUncheckedCreateInput[] = [];

    table.slice(1).forEach((row, index) => {
      const line = index + 2;
      const fail = (reason: string) => errors.push({ line, reason });
      const lang = col(row, 'lang');
      const text = col(row, 'text');
      const status = col(row, 'status') || 'active';
      const season = col(row, 'season');
      const groupKey = col(row, 'group_key') || `q_${randomUUID().slice(0, 8)}`;
      if (!(LOCALES as readonly string[]).includes(lang)) return fail('lang');
      if (text.length < 3 || text.length > 200) return fail('text length');
      if (!(STATUSES as readonly string[]).includes(status)) return fail('status');
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(groupKey)) return fail('group_key');
      if (season && !seasons.has(season)) return fail('season');
      const options = [1, 2, 3, 4].map((n) => ({
        emoji: col(row, `o${n}_emoji`),
        label: col(row, `o${n}_label`),
      }));
      if (options.some((o) => !o.emoji || !o.label || o.label.length > 40 || o.emoji.length > 8))
        return fail('options');
      valid.push({
        groupKey,
        lang,
        section: col(row, 'section') || 'daily',
        seasonId: season ? seasons.get(season)! : null,
        text,
        options,
        status: status as (typeof STATUSES)[number],
      });
    });

    if (!dto.dryRun && errors.length === 0) {
      await this.prisma.$transaction(
        valid.map((data) =>
          this.prisma.bizQuestion.upsert({
            where: { groupKey_lang: { groupKey: data.groupKey, lang: data.lang } },
            create: data,
            update: {
              text: data.text,
              options: data.options,
              section: data.section,
              seasonId: data.seasonId,
              status: data.status,
            },
          }),
        ),
      );
      await this.audit.record(req, {
        action: 'question.import',
        targetType: 'question',
        after: { rows: valid.length },
      });
    }
    return { rows: valid.length, errors, applied: !dto.dryRun && errors.length === 0 };
  }

  // ------------------------------------------------------------------ seasons

  @Get('seasons')
  @Permissions('content.read')
  seasons() {
    return this.prisma.season.findMany({ orderBy: { startsAt: 'asc' } });
  }

  @Post('seasons')
  @HttpCode(201)
  @Permissions('content.write')
  async createSeason(@Body() dto: SeasonDto, @Req() req: AdminRequest) {
    if (new Date(dto.endsAt) <= new Date(dto.startsAt)) {
      throw new BadRequestException({
        code: 'SEASON_DATES',
        message: 'The season must end after it starts',
      });
    }
    if (await this.prisma.season.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException({ code: 'SEASON_EXISTS', message: 'Season code is taken' });
    }
    const season = await this.prisma.season.create({
      data: {
        code: dto.code,
        startsAt: new Date(dto.startsAt),
        endsAt: new Date(dto.endsAt),
        ...seasonPresentation(dto),
      },
    });
    await this.audit.record(req, {
      action: 'season.create',
      targetType: 'season',
      targetId: season.id,
      after: dto,
    });
    return { id: season.id };
  }

  @Put('seasons/:id')
  @Permissions('content.write')
  async updateSeason(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SeasonDto,
    @Req() req: AdminRequest,
  ) {
    const season = await this.prisma.season.findUnique({ where: { id } });
    if (!season)
      throw new NotFoundException({ code: 'SEASON_NOT_FOUND', message: 'Season not found' });
    if (new Date(dto.endsAt) <= new Date(dto.startsAt)) {
      throw new BadRequestException({
        code: 'SEASON_DATES',
        message: 'The season must end after it starts',
      });
    }
    await this.prisma.season.update({
      where: { id },
      data: {
        code: dto.code,
        startsAt: new Date(dto.startsAt),
        endsAt: new Date(dto.endsAt),
        ...seasonPresentation(dto),
      },
    });
    await this.audit.record(req, {
      action: 'season.update',
      targetType: 'season',
      targetId: id,
      before: { code: season.code, startsAt: season.startsAt, endsAt: season.endsAt },
      after: dto,
    });
    return { ok: true };
  }

  // ------------------------------------------------------------------ games (13.2.1)

  @Get('games')
  @Permissions('content.read')
  games() {
    return this.settings.games();
  }

  @Put('games/:code')
  @Permissions('content.write')
  async setGame(
    @Param('code') code: string,
    @Body() dto: GameDto,
    @CurrentAdmin() admin: AdminPrincipal,
    @Req() req: AdminRequest,
  ) {
    if (!(GAME_CODES as string[]).includes(code)) {
      throw new NotFoundException({ code: 'GAME_NOT_FOUND', message: 'Unknown game' });
    }
    const before = await this.settings.game(code as GameCode);
    await this.settings.setGame(code as GameCode, dto, admin.id);
    await this.audit.record(req, {
      action: 'game.config',
      targetType: 'game',
      targetId: code,
      before,
      after: dto,
    });
    return { ok: true };
  }
}
