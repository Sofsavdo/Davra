import { type PrismaClient } from '../generated/prisma/client';

interface SeasonSeed {
  code: string;
  startsAt: string;
  endsAt: string;
  names: { uz: string; ru: string; en: string };
  heroGame: string;
  skin: { from: string; to: string; accent: string; elements: string[] };
}

/**
 * The fixed-date part of the calendar (TZ 2.3). Ramadan and Hayit move every year, so an admin adds
 * them from the panel; nothing here is overwritten once it exists.
 */
const SEEDS: SeasonSeed[] = [
  {
    code: 'new_year_2027',
    startsAt: '2026-12-01T00:00:00+05:00',
    endsAt: '2027-01-15T00:00:00+05:00',
    names: { uz: 'Yangi yil', ru: 'Новый год', en: 'New Year' },
    heroGame: 'biz',
    skin: {
      from: '#7f1d1d',
      to: '#166534',
      accent: '#fef3c7',
      elements: ['🎄', '⭐', '🎁', '❄️', '🔔'],
    },
  },
  {
    code: 'navruz_2027',
    startsAt: '2027-03-01T00:00:00+05:00',
    endsAt: '2027-04-01T00:00:00+05:00',
    names: { uz: 'Navro‘z', ru: 'Навруз', en: 'Navruz' },
    heroGame: 'biz',
    skin: {
      from: '#14532d',
      to: '#65a30d',
      accent: '#fefce8',
      elements: ['🌷', '🍲', '🌱', '☀️', '🥚'],
    },
  },
  {
    code: 'exams_2027',
    startsAt: '2027-05-01T00:00:00+05:00',
    endsAt: '2027-08-01T00:00:00+05:00',
    names: { uz: 'Imtihon va bitiruv', ru: 'Экзамены и выпускной', en: 'Exams and graduation' },
    heroGame: 'blitz',
    skin: { from: '#1e3a8a', to: '#0ea5e9', accent: '#f0f9ff', elements: ['📚', '✏️', '🎓', '🧠'] },
  },
  {
    code: 'school_2027',
    startsAt: '2027-08-25T00:00:00+05:00',
    endsAt: '2027-09-10T00:00:00+05:00',
    names: { uz: '1-sentabr', ru: '1 сентября', en: 'Back to school' },
    heroGame: 'word_top',
    skin: { from: '#7c2d12', to: '#f59e0b', accent: '#fffbeb', elements: ['🎒', '📖', '🔔'] },
  },
  {
    code: 'teachers_2027',
    startsAt: '2027-09-25T00:00:00+05:00',
    endsAt: '2027-10-06T00:00:00+05:00',
    names: {
      uz: 'Ustoz va murabbiylar kuni',
      ru: 'День учителя и наставника',
      en: "Teachers' Day",
    },
    heroGame: 'cards',
    skin: { from: '#831843', to: '#ec4899', accent: '#fdf2f8', elements: ['🍎', '📓', '💐'] },
  },
];

export async function seedSeasons(prisma: PrismaClient): Promise<number> {
  let created = 0;
  for (const s of SEEDS) {
    const existing = await prisma.season.findUnique({ where: { code: s.code } });
    if (existing) {
      // The BIZ seed creates the first two rows with dates only; add the presentation once,
      // and never touch a season an admin has already named.
      const named = Object.keys((existing.names as Record<string, string>) ?? {}).length > 0;
      if (!named) {
        await prisma.season.update({
          where: { code: s.code },
          data: { names: s.names, skin: s.skin, heroGame: s.heroGame },
        });
      }
      continue;
    }
    await prisma.season.create({
      data: {
        code: s.code,
        startsAt: new Date(s.startsAt),
        endsAt: new Date(s.endsAt),
        names: s.names,
        skin: s.skin,
        heroGame: s.heroGame,
      },
    });
    created += 1;
  }
  return created;
}
