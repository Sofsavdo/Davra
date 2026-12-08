import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LOCALES } from '@davra/shared';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { AdminGuard, Permissions } from '../admin/admin.guard';
import { type AdminRequest } from '../admin/admin.types';
import { AuditService } from '../admin/audit.service';
import { parseCsv } from '../admin/csv';
import { PrismaService } from '../../prisma/prisma.service';
import { MIN_WORD_LENGTH, normalizeWord } from './word-top-rules';

const MAX_ROWS = 50_000;
const BATCH = 1000;

class ImportDto {
  @IsString() @MaxLength(4_000_000) csv!: string;
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

/** Admin word bank for SO'Z TOP (TZ 4.4, 8.2.3): dictionary words and translation pairs by CSV. */
@ApiTags('admin')
@UseGuards(AdminGuard)
@Controller('admin/words')
export class AdminWordTopController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('stats')
  @Permissions('content.read')
  async stats() {
    const [words, pairs] = await Promise.all([
      this.prisma.wordBank.groupBy({ by: ['lang'], _count: { _all: true } }),
      this.prisma.wordPair.groupBy({ by: ['fromLang', 'toLang'], _count: { _all: true } }),
    ]);
    return {
      words: words.map((w) => ({ lang: w.lang, count: w._count._all })),
      pairs: pairs.map((p) => ({ from: p.fromLang, to: p.toLang, count: p._count._all })),
    };
  }

  /**
   * Header `lang,word` adds dictionary words; header `from_lang,word,to_lang,translation` adds
   * translation pairs. Existing rows are kept; one bad line rejects the whole file.
   */
  @Post('import')
  @Permissions('content.write')
  async import(@Body() dto: ImportDto, @Req() req: AdminRequest) {
    const table = parseCsv(dto.csv);
    const header = table[0]?.map((h) => h.trim().toLowerCase()) ?? [];
    const isPairs = header.includes('translation');
    const need = isPairs ? ['from_lang', 'word', 'to_lang', 'translation'] : ['lang', 'word'];
    if (need.some((h) => !header.includes(h))) {
      throw new BadRequestException({
        code: 'CSV_HEADER',
        message: `Header must contain: ${need.join(',')}`,
      });
    }
    if (table.length - 1 > MAX_ROWS) {
      throw new BadRequestException({
        code: 'CSV_TOO_LARGE',
        message: `At most ${MAX_ROWS} rows per import`,
      });
    }
    const col = (row: string[], name: string) => (row[header.indexOf(name)] ?? '').trim();
    const isLang = (v: string) => (LOCALES as readonly string[]).includes(v);
    const errors: { line: number; reason: string }[] = [];
    const words: { lang: string; word: string; length: number }[] = [];
    const pairs: { fromLang: string; word: string; toLang: string; translation: string }[] = [];

    table.slice(1).forEach((row, index) => {
      const line = index + 2;
      const fail = (reason: string) => errors.push({ line, reason });
      if (isPairs) {
        const fromLang = col(row, 'from_lang');
        const toLang = col(row, 'to_lang');
        const word = col(row, 'word');
        const translation = col(row, 'translation');
        if (!isLang(fromLang) || !isLang(toLang) || fromLang === toLang) return fail('lang');
        if (!word || word.length > 48 || !translation || translation.length > 48) {
          return fail('text length');
        }
        pairs.push({ fromLang, word, toLang, translation });
        return;
      }
      const lang = col(row, 'lang');
      const word = normalizeWord(col(row, 'word'));
      if (!isLang(lang)) return fail('lang');
      if (word.length < MIN_WORD_LENGTH || word.length > 32) return fail('word length');
      if (!/^[\p{L}]+$/u.test(word)) return fail('word letters');
      words.push({ lang, word, length: word.length });
    });

    const applied = !dto.dryRun && errors.length === 0;
    let added = 0;
    if (applied) {
      for (let i = 0; i < Math.max(words.length, pairs.length); i += BATCH) {
        if (isPairs) {
          added += (
            await this.prisma.wordPair.createMany({
              data: pairs.slice(i, i + BATCH),
              skipDuplicates: true,
            })
          ).count;
        } else {
          added += (
            await this.prisma.wordBank.createMany({
              data: words.slice(i, i + BATCH),
              skipDuplicates: true,
            })
          ).count;
        }
      }
      await this.audit.record(req, {
        action: 'words.import',
        targetType: isPairs ? 'word_pair' : 'word_bank',
        after: { rows: words.length + pairs.length, added },
      });
    }
    return { rows: words.length + pairs.length, added, errors, applied };
  }
}
