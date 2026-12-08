import { type PrismaClient } from '../generated/prisma/client';
import { normalizeWord } from '../modules/word-top/word-top-rules';
import { SEED_WORDS, seedPairs } from './word-top-seed';

/** Idempotent: existing rows are left as they are. */
export async function seedWordTop(prisma: PrismaClient): Promise<number> {
  const words = Object.entries(SEED_WORDS).flatMap(([lang, list]) =>
    list.map((w) => {
      const word = normalizeWord(w);
      return { lang, word, length: word.length };
    }),
  );
  const a = await prisma.wordBank.createMany({ data: words, skipDuplicates: true });
  const b = await prisma.wordPair.createMany({ data: seedPairs(), skipDuplicates: true });
  return a.count + b.count;
}
