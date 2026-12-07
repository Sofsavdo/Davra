import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { filterText, type FilterOptions, type FilterResult } from './text-filter';
import { toCompactSkeleton, toWords } from './normalize';

const CACHE_MS = 60_000;

/**
 * Applies the built-in dictionaries plus the admin-editable `word_filters` (TZ 7.1) to any user text.
 * Extra terms are cached for a minute, so an admin change takes effect almost immediately.
 */
@Injectable()
export class WordFilterService {
  private cache: { at: number; stems: string[]; words: string[] } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async check(input: string, options: Omit<FilterOptions, 'extra'>): Promise<FilterResult> {
    const extra = await this.extra();
    return filterText(input, { ...options, extra });
  }

  invalidate(): void {
    this.cache = null;
  }

  private async extra(): Promise<{ stems: string[]; words: string[] }> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache;
    const rows = await this.prisma.wordFilter.findMany({ where: { active: true } });
    const stems = rows
      .filter((r) => r.kind === 'stem')
      .map((r) => toCompactSkeleton(r.term))
      .filter(Boolean);
    const words = rows.filter((r) => r.kind === 'word').flatMap((r) => toWords(r.term));
    this.cache = { at: Date.now(), stems, words };
    return this.cache;
  }
}
