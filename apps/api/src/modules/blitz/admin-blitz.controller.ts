import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LOCALES } from '@davra/shared';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { parseCsv } from '../admin/csv';
import { PrismaService } from '../../prisma/prisma.service';
import { BLITZ_CATEGORIES, CEFR_LEVELS } from './blitz-scoring';

const HEADER = ['category', 'lang', 'text', 'o1', 'o2', 'o3', 'o4', 'correct'];
const MAX_ROWS = 5000;

class ImportDto {
  @IsString() @MaxLength(2_000_000) csv!: string;
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

interface Row {
  category: string;
  level: string | null;
  lang: string;
  text: string;
  options: string[];
  correct: number;
}

/** Admin question bank for BLITZ (TZ 4.4, 8.2.3): import by CSV, counts per category. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/blitz')
export class AdminBlitzController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('stats')
  @Permissions('content.read')
  async stats() {
    const rows = await this.prisma.blitzQuestion.groupBy({
      by: ['category', 'lang'],
      where: { active: true },
      _count: { _all: true },
    });
    return {
      categories: BLITZ_CATEGORIES,
      counts: rows.map((r) => ({ category: r.category, lang: r.lang, count: r._count._all })),
    };
  }

  /**
   * Header: category,lang,text,o1,o2,o3,o4,correct (1-4); optional `level` (A1-C1).
   * Rows are upserted by (lang, category, text). One bad line rejects the whole file.
   */
  @Post('import')
  @Permissions('content.write')
  async import(@Body() dto: ImportDto, @Req() req: AdminRequest) {
    const table = parseCsv(dto.csv);
    const header = table[0]?.map((h) => h.trim().toLowerCase());
    if (!header || HEADER.some((h) => !header.includes(h))) {
      throw new BadRequestException({
        code: 'CSV_HEADER',
        message: `Header must contain: ${HEADER.join(',')}`,
      });
    }
    if (table.length - 1 > MAX_ROWS) {
      throw new BadRequestException({
        code: 'CSV_TOO_LARGE',
        message: `At most ${MAX_ROWS} rows per import`,
      });
    }
    const col = (row: string[], name: string) => (row[header.indexOf(name)] ?? '').trim();
    const errors: { line: number; reason: string }[] = [];
    const valid: Row[] = [];

    table.slice(1).forEach((row, index) => {
      const line = index + 2;
      const fail = (reason: string) => errors.push({ line, reason });
      const category = col(row, 'category');
      const lang = col(row, 'lang');
      const text = col(row, 'text');
      const level = header.includes('level') ? col(row, 'level') : '';
      const correct = Number(col(row, 'correct'));
      const options = [1, 2, 3, 4].map((n) => col(row, `o${n}`));
      if (!(BLITZ_CATEGORIES as readonly string[]).includes(category)) return fail('category');
      if (!(LOCALES as readonly string[]).includes(lang)) return fail('lang');
      if (level && !(CEFR_LEVELS as readonly string[]).includes(level)) return fail('level');
      if (text.length < 3 || text.length > 240) return fail('text length');
      if (options.some((o) => !o || o.length > 80)) return fail('options');
      if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return fail('duplicate options');
      if (!Number.isInteger(correct) || correct < 1 || correct > 4) return fail('correct');
      valid.push({ category, level: level || null, lang, text, options, correct: correct - 1 });
    });

    const applied = !dto.dryRun && errors.length === 0;
    if (applied) {
      await this.prisma.$transaction(
        valid.map((r) =>
          this.prisma.blitzQuestion.upsert({
            where: { lang_category_text: { lang: r.lang, category: r.category, text: r.text } },
            create: r,
            update: { level: r.level, options: r.options, correct: r.correct, active: true },
          }),
        ),
      );
      await this.audit.record(req, {
        action: 'blitz.import',
        targetType: 'blitz_question',
        after: { rows: valid.length },
      });
    }
    return { rows: valid.length, errors, applied };
  }
}
