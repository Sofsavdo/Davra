import { type PrismaClient } from '../generated/prisma/client';
import { SEED_QUESTIONS, SEED_SEASONS } from './biz-questions';

const LANGS = ['uz', 'ru', 'en'] as const;

/**
 * Upserts seasons and starter questions; quality counters are kept. `overwrite` (the dev seed)
 * corrects text and dates of existing rows. The production content sync passes `false`: staff edit
 * these rows in the admin panel (questions, season dates), and a deploy must never undo that.
 */
export async function seedBiz(prisma: PrismaClient, overwrite = true): Promise<number> {
  const seasonIds = new Map<string, string>();
  for (const s of SEED_SEASONS) {
    const season = await prisma.season.upsert({
      where: { code: s.code },
      create: { code: s.code, startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt) },
      update: overwrite ? { startsAt: new Date(s.startsAt), endsAt: new Date(s.endsAt) } : {},
    });
    seasonIds.set(s.code, season.id);
  }
  let count = 0;
  for (const q of SEED_QUESTIONS) {
    const seasonId = q.season ? (seasonIds.get(q.season) ?? null) : null;
    for (const lang of LANGS) {
      const [text, ...labels] = q[lang];
      const options = labels.map((label, i) => ({ emoji: q.emoji[i], label }));
      await prisma.bizQuestion.upsert({
        where: { groupKey_lang: { groupKey: q.key, lang } },
        create: { groupKey: q.key, lang, section: q.section, seasonId, text, options },
        update: overwrite ? { section: q.section, seasonId, text, options } : {},
      });
      count++;
    }
  }
  return count;
}
