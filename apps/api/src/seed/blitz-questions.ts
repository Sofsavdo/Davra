/**
 * Starter BLITZ questions (TZ 4.4). Only a seed so the game works from day one: general knowledge,
 * simple logic and English basics in uz/ru/en. The launch target (3 000+ questions, CEFR, IELTS and
 * Russian categories) is content work done through the admin importer (Q78).
 */

import { moreBlitz } from './blitz-questions-more';
import { EXTRA_GENERAL } from './blitz-extra-general';
import { extraEnglish } from './blitz-extra-english';
import { logicNumberItems, logicWordItems, mathItems } from './blitz-extra-numbers';
import { GENERAL_2, SCIENCE_2, UZBEKISTAN_2 } from './blitz-extra-more';
import { SCIENCE } from './blitz-extra-science';
import { factsToItems } from './blitz-extra-types';
import { UZBEKISTAN } from './blitz-extra-uzbekistan';

export interface SeedBlitz {
  category: string;
  level?: string;
  lang: 'uz' | 'ru' | 'en';
  text: string;
  /** Correct option first; `seedBlitz` rotates it so the key is not always option 1. */
  options: [string, string, string, string];
}

type Facts = Record<'uz' | 'ru' | 'en', [string, string, string, string, string]>;

const GENERAL: Facts[] = [
  {
    uz: ['O‘zbekiston poytaxti qaysi shahar?', 'Toshkent', 'Samarqand', 'Buxoro', 'Xiva'],
    ru: ['Какой город — столица Узбекистана?', 'Ташкент', 'Самарканд', 'Бухара', 'Хива'],
    en: ['Which city is the capital of Uzbekistan?', 'Tashkent', 'Samarkand', 'Bukhara', 'Khiva'],
  },
  {
    uz: ['Eng katta sayyora qaysi?', 'Yupiter', 'Mars', 'Venera', 'Yer'],
    ru: ['Какая планета самая большая?', 'Юпитер', 'Марс', 'Венера', 'Земля'],
    en: ['Which planet is the largest?', 'Jupiter', 'Mars', 'Venus', 'Earth'],
  },
  {
    uz: ['Suvning kimyoviy formulasi qaysi?', 'H2O', 'CO2', 'O2', 'NaCl'],
    ru: ['Какова химическая формула воды?', 'H2O', 'CO2', 'O2', 'NaCl'],
    en: ['What is the chemical formula of water?', 'H2O', 'CO2', 'O2', 'NaCl'],
  },
  {
    uz: ['Haftada necha kun bor?', '7', '5', '6', '8'],
    ru: ['Сколько дней в неделе?', '7', '5', '6', '8'],
    en: ['How many days are there in a week?', '7', '5', '6', '8'],
  },
  {
    uz: ['O‘zbekiston qaysi qit’ada joylashgan?', 'Osiyo', 'Yevropa', 'Afrika', 'Avstraliya'],
    ru: ['На каком материке находится Узбекистан?', 'Азия', 'Европа', 'Африка', 'Австралия'],
    en: ['On which continent is Uzbekistan?', 'Asia', 'Europe', 'Africa', 'Australia'],
  },
  {
    uz: [
      '“Xamsa” asarining muallifi kim?',
      'Alisher Navoiy',
      'Abdulla Qodiriy',
      'Cho‘lpon',
      'Oybek',
    ],
    ru: ['Кто автор «Хамсы»?', 'Алишер Навои', 'Абдулла Кадыри', 'Чулпан', 'Айбек'],
    en: ['Who wrote the “Khamsa”?', 'Alisher Navoi', 'Abdulla Qodiriy', 'Cho‘lpon', 'Oybek'],
  },
  {
    uz: ['Suv dengiz sathida necha daraja Selsiyda qaynaydi?', '100', '90', '120', '80'],
    ru: ['При скольких градусах Цельсия кипит вода на уровне моря?', '100', '90', '120', '80'],
    en: ['At what temperature in °C does water boil at sea level?', '100', '90', '120', '80'],
  },
  {
    uz: ['Dunyoda nechta qit’a bor?', '7', '6', '5', '8'],
    ru: ['Сколько континентов на Земле?', '7', '6', '5', '8'],
    en: ['How many continents are there?', '7', '6', '5', '8'],
  },
  {
    uz: ['Eng katta okean qaysi?', 'Tinch okeani', 'Atlantika', 'Hind okeani', 'Shimoliy Muz'],
    ru: ['Какой океан самый большой?', 'Тихий', 'Атлантический', 'Индийский', 'Северный Ледовитый'],
    en: ['Which ocean is the largest?', 'Pacific', 'Atlantic', 'Indian', 'Arctic'],
  },
  {
    uz: ['Quruqlikdagi eng tez hayvon qaysi?', 'Gepard', 'Sher', 'Ot', 'Bo‘ri'],
    ru: ['Какое наземное животное самое быстрое?', 'Гепард', 'Лев', 'Лошадь', 'Волк'],
    en: ['Which land animal is the fastest?', 'Cheetah', 'Lion', 'Horse', 'Wolf'],
  },
];

const WORDS: { en: string; uz: string; ru: string; wrongUz: string[]; wrongRu: string[] }[] = [
  {
    en: 'apple',
    uz: 'olma',
    ru: 'яблоко',
    wrongUz: ['nok', 'uzum', 'anor'],
    wrongRu: ['груша', 'виноград', 'гранат'],
  },
  {
    en: 'house',
    uz: 'uy',
    ru: 'дом',
    wrongUz: ['yo‘l', 'daraxt', 'eshik'],
    wrongRu: ['дорога', 'дерево', 'дверь'],
  },
  {
    en: 'water',
    uz: 'suv',
    ru: 'вода',
    wrongUz: ['sut', 'choy', 'shamol'],
    wrongRu: ['молоко', 'чай', 'ветер'],
  },
  {
    en: 'book',
    uz: 'kitob',
    ru: 'книга',
    wrongUz: ['qalam', 'daftar', 'stol'],
    wrongRu: ['ручка', 'тетрадь', 'стол'],
  },
  {
    en: 'friend',
    uz: 'do‘st',
    ru: 'друг',
    wrongUz: ['dushman', 'qo‘shni', 'o‘qituvchi'],
    wrongRu: ['враг', 'сосед', 'учитель'],
  },
  {
    en: 'school',
    uz: 'maktab',
    ru: 'школа',
    wrongUz: ['bog‘', 'bozor', 'kasalxona'],
    wrongRu: ['сад', 'рынок', 'больница'],
  },
  {
    en: 'city',
    uz: 'shahar',
    ru: 'город',
    wrongUz: ['qishloq', 'tog‘', 'ko‘l'],
    wrongRu: ['деревня', 'гора', 'озеро'],
  },
  {
    en: 'bread',
    uz: 'non',
    ru: 'хлеб',
    wrongUz: ['guruch', 'go‘sht', 'tuz'],
    wrongRu: ['рис', 'мясо', 'соль'],
  },
  {
    en: 'sun',
    uz: 'quyosh',
    ru: 'солнце',
    wrongUz: ['oy', 'yulduz', 'bulut'],
    wrongRu: ['луна', 'звезда', 'облако'],
  },
  {
    en: 'night',
    uz: 'tun',
    ru: 'ночь',
    wrongUz: ['tong', 'kun', 'kech'],
    wrongRu: ['утро', 'день', 'вечер'],
  },
];

const GRAMMAR: [string, string, string, string, string][] = [
  ['She ___ to school every day.', 'goes', 'go', 'going', 'gone'],
  ['They ___ football now.', 'are playing', 'plays', 'played', 'play'],
  ['I ___ breakfast at 8 this morning.', 'had', 'have', 'has', 'having'],
  ['He is ___ than his brother.', 'taller', 'tall', 'tallest', 'more tall'],
  ['We ___ in Tashkent since 2010.', 'have lived', 'live', 'lived', 'are living'],
  ['There ___ two books on the table.', 'are', 'is', 'be', 'am'],
  ['She ___ coffee.', 'doesn’t like', 'don’t like', 'not like', 'isn’t like'],
  ['I look forward to ___ you.', 'seeing', 'see', 'saw', 'to see'],
  ['If it rains, we ___ at home.', 'will stay', 'stayed', 'would stayed', 'staying'],
  ['The opposite of “big” is…', 'small', 'red', 'fast', 'new'],
];

/** Deterministic logic items: language-neutral numbers, so every language gets the same ten. */
function logic(): { text: string; options: [string, string, string, string] }[] {
  const out: { text: string; options: [string, string, string, string] }[] = [];
  for (const [a, b] of [
    [7, 8],
    [6, 9],
    [12, 5],
    [9, 9],
    [11, 4],
  ] as const) {
    out.push({
      text: `${a} × ${b} = ?`,
      options: [String(a * b), String(a * b + 2), String(a * b - 3), String(a * b + 10)],
    });
  }
  for (const [start, step] of [
    [2, 3],
    [5, 5],
    [1, 4],
    [10, 7],
    [3, 6],
  ] as const) {
    const seq = [0, 1, 2, 3].map((i) => start + step * i);
    const next = start + step * 4;
    out.push({
      text: `${seq.join(', ')}, ?`,
      options: [String(next), String(next + 1), String(next - 2), String(next + step)],
    });
  }
  return out;
}

export function blitzSeed(): SeedBlitz[] {
  const items: SeedBlitz[] = [...moreBlitz()];
  for (const f of GENERAL) {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      const [text, ...options] = f[lang];
      items.push({ category: 'general', lang, text, options: options as SeedBlitz['options'] });
    }
  }
  for (const w of WORDS) {
    items.push({
      category: 'english',
      level: 'A1',
      lang: 'uz',
      text: `“${w.en}” so‘zining tarjimasi qaysi?`,
      options: [w.uz, ...w.wrongUz] as SeedBlitz['options'],
    });
    items.push({
      category: 'english',
      level: 'A1',
      lang: 'ru',
      text: `Как переводится «${w.en}»?`,
      options: [w.ru, ...w.wrongRu] as SeedBlitz['options'],
    });
  }
  for (const [text, ...options] of GRAMMAR) {
    items.push({
      category: 'english',
      level: 'A2',
      lang: 'en',
      text,
      options: options as SeedBlitz['options'],
    });
  }
  for (const l of logic()) {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      items.push({ category: 'logic', lang, text: l.text, options: l.options });
    }
  }
  items.push(
    ...factsToItems('general', [...EXTRA_GENERAL, ...GENERAL_2]),
    ...factsToItems('science', [...SCIENCE, ...SCIENCE_2]),
    ...factsToItems('uzbekistan', [...UZBEKISTAN, ...UZBEKISTAN_2]),
    ...extraEnglish(),
    ...mathItems(),
    ...logicNumberItems(),
    ...logicWordItems(),
  );
  // The same question text in one category and language is stored once.
  const seen = new Set<string>();
  return items.filter((q) => {
    const key = `${q.lang}|${q.category}|${q.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
