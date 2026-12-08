/**
 * Starter SO'Z TOP data (TZ 4.4). A seed only: it makes the game playable in English and Russian
 * and gives the translation mode ten pairs per direction. The launch target (20 000 words in uz,
 * ru and en) is content work through `POST /admin/words/import` (Q80).
 */

export const SEED_WORDS: Record<'en' | 'ru' | 'uz', string[]> = {
  en: [
    // garden
    ...'garden danger range anger grand grade dare dear read gear rage aged near earn and den end red ran rag age ear are era'.split(
      ' ',
    ),
    // planet
    ...'planet plane panel plant plate petal leapt lane lean leap pale peal plan plea late tale teal tape pelt pant ant ate eat tea tap pan pat ape ale lap pet pen net ten'.split(
      ' ',
    ),
    // winter
    ...'winter twin wire write wine tire rent tier wet win tin wit rite newt writ'.split(' '),
    // flower
    ...'flower flow fowl lower owe row low owl fore role wore flew elf for foe woe roe ore'.split(
      ' ',
    ),
    // monkey
    ...'monkey money key men one yen'.split(' '),
  ],
  ru: [
    ...'машина шина мина наши шаман миша нами ниша'.split(' '),
    ...'картина кит тир танк рана тара тина кран арка икра карт'.split(' '),
    ...'столица стол лист сито лоси лица сила стали слот тол'.split(' '),
    ...'работа рот бар раб тара оба'.split(' '),
    ...'дорога год рог город дар рад гора'.split(' '),
  ],
  // Small, hand-checked clusters: each 6–7 letter seed has at least three shorter real words,
  // so the letters mode can deal a round. The full dictionary still comes through the importer (Q80).
  uz: [
    ...'daryo dor yor bahor bor bar'.split(' '),
    ...'shahar har shar sahar asr'.split(' '),
    ...'bolalar bola lola alla ola lab ball rol'.split(' '),
    ...'olmazor olma orom mozor mol lom'.split(' '),
    ...'kitobim kitob tik bit kim tok'.split(' '),
    ...'tomosha tom osh mosh tosh som'.split(' '),
    ...'qishloq qish qosh qoq hol'.split(' '),
  ],
};

const BASE: { en: string; uz: string; ru: string }[] = [
  { en: 'apple', uz: 'olma', ru: 'яблоко' },
  { en: 'house', uz: 'uy', ru: 'дом' },
  { en: 'water', uz: 'suv', ru: 'вода' },
  { en: 'book', uz: 'kitob', ru: 'книга' },
  { en: 'friend', uz: 'do‘st', ru: 'друг' },
  { en: 'school', uz: 'maktab', ru: 'школа' },
  { en: 'city', uz: 'shahar', ru: 'город' },
  { en: 'bread', uz: 'non', ru: 'хлеб' },
  { en: 'sun', uz: 'quyosh', ru: 'солнце' },
  { en: 'night', uz: 'tun', ru: 'ночь' },
  { en: 'river', uz: 'daryo', ru: 'река' },
  { en: 'spring', uz: 'bahor', ru: 'весна' },
];

export type Lang = 'en' | 'uz' | 'ru';

/** Every ordered pair of different languages, built from one table so the directions agree. */
export function seedPairs(): { fromLang: Lang; word: string; toLang: Lang; translation: string }[] {
  const langs: Lang[] = ['en', 'uz', 'ru'];
  const out: { fromLang: Lang; word: string; toLang: Lang; translation: string }[] = [];
  for (const row of BASE) {
    for (const from of langs) {
      for (const to of langs) {
        if (from !== to)
          out.push({ fromLang: from, word: row[from], toLang: to, translation: row[to] });
      }
    }
  }
  return out;
}
