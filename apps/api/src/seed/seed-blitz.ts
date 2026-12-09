import { type PrismaClient } from '../generated/prisma/client';
import { blitzSeed } from './blitz-questions';

/**
 * Upserts the starter BLITZ questions; the correct option rotates by position so the key is not fixed.
 * With `overwrite = false` (production content sync) an existing row, which staff may have corrected
 * through the admin import, is left as it is.
 */
export async function seedBlitz(prisma: PrismaClient, overwrite = true): Promise<number> {
  const items = blitzSeed();
  if (!overwrite) {
    // Fill-only path (runs on every start-up): one bulk insert per chunk, existing rows stay untouched.
    const rows = items.map((q, i) => {
      const shift = i % 4;
      return {
        category: q.category,
        level: q.level ?? null,
        lang: q.lang,
        text: q.text,
        options: q.options.map((_, k) => q.options[(k + 4 - shift) % 4]!),
        correct: shift,
      };
    });
    for (let from = 0; from < rows.length; from += 500) {
      await prisma.blitzQuestion.createMany({
        data: rows.slice(from, from + 500),
        skipDuplicates: true,
      });
    }
    return items.length;
  }
  for (const [i, q] of items.entries()) {
    const shift = i % 4;
    const options = q.options.map((_, k) => q.options[(k + 4 - shift) % 4]!);
    const correct = shift; // the original first option moved to index `shift`
    await prisma.blitzQuestion.upsert({
      where: { lang_category_text: { lang: q.lang, category: q.category, text: q.text } },
      create: {
        category: q.category,
        level: q.level ?? null,
        lang: q.lang,
        text: q.text,
        options,
        correct,
      },
      update: overwrite ? { level: q.level ?? null, options, correct } : {},
    });
  }
  return items.length;
}
