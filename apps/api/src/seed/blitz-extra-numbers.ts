import type { SeedBlitz } from './blitz-questions';
import { T, type Fact, factsToItems } from './blitz-extra-types';

type Four = [string, string, string, string];

/** Small deterministic PRNG so the seed never changes between runs. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Correct answer first, three distinct plausible wrong numbers on both sides of it. */
function numeric(correct: number, spread: number, r: () => number): Four {
  const deltas: number[] = [];
  for (let width = spread; deltas.length < 6; width += 2) {
    deltas.length = 0;
    for (let d = -width; d <= width; d += 1) if (d !== 0 && correct + d >= 0) deltas.push(d);
  }
  const wrong: number[] = [];
  while (wrong.length < 3) {
    const d = deltas.splice(Math.floor(r() * deltas.length), 1)[0]!;
    wrong.push(correct + d);
  }
  return [String(correct), ...wrong.map(String)] as Four;
}

const LANGS = ['uz', 'ru', 'en'] as const;
const neutral = (category: string, text: string, options: Four, level?: string): SeedBlitz[] =>
  LANGS.map((lang) => ({ category, lang, text, options, ...(level ? { level } : {}) }));

/** Mental arithmetic for the BLITZ "math" category: language-neutral, generated, deterministic. */
export function mathItems(): SeedBlitz[] {
  const r = rng(2701);
  const out: SeedBlitz[] = [];
  const seen = new Set<string>();
  const add = (text: string, correct: number, spread: number) => {
    if (seen.has(text)) return;
    seen.add(text);
    out.push(...neutral('math', text, numeric(correct, spread, r)));
  };
  for (let a = 6; a <= 19; a += 1) {
    for (const b of [3, 4, 6, 7, 8, 9, 12]) add(`${a} × ${b} = ?`, a * b, 8);
  }
  for (let i = 0; i < 40; i += 1) {
    const a = 20 + Math.floor(r() * 180);
    const b = 11 + Math.floor(r() * 90);
    add(`${a} + ${b} = ?`, a + b, 10);
    add(`${a + b} − ${b} = ?`, a, 10);
  }
  for (const p of [10, 20, 25, 50, 5, 15, 30, 75]) {
    for (const n of [40, 80, 120, 200, 360, 500]) add(`${p}% × ${n} = ?`, (p * n) / 100, 12);
  }
  for (let n = 11; n <= 25; n += 1) add(`${n}² = ?`, n * n, 15);
  for (const n of [4, 9, 16, 25, 36, 49, 64, 81, 100, 121, 144, 169, 196, 225]) {
    add(`√${n} = ?`, Math.round(Math.sqrt(n)), 3);
  }
  for (let i = 0; i < 40; i += 1) {
    const x = 2 + Math.floor(r() * 14);
    const m = 2 + Math.floor(r() * 6);
    const c = 1 + Math.floor(r() * 20);
    add(`${m}x + ${c} = ${m * x + c}, x = ?`, x, 4);
  }
  for (let i = 0; i < 25; i += 1) {
    const b = 3 + Math.floor(r() * 9);
    const q = 4 + Math.floor(r() * 20);
    add(`${b * q} ÷ ${b} = ?`, q, 6);
  }
  for (const [text, options] of [
    ['1/2 + 1/4 = ?', ['3/4', '2/6', '1/6', '2/4']],
    ['1/2 + 1/3 = ?', ['5/6', '2/5', '1/5', '3/6']],
    ['3/4 − 1/4 = ?', ['1/2', '2/4', '1/4', '3/8']],
    ['2/3 × 3/4 = ?', ['1/2', '6/7', '5/12', '2/4']],
    ['0,5 + 0,25 = ?', ['0,75', '0,3', '0,55', '0,7']],
    ['1,5 × 4 = ?', ['6', '5,5', '5', '7']],
    ['Σ 1 + 2 + 3 + … + 10 = ?', ['55', '50', '45', '60']],
    ['2⁵ = ?', ['32', '25', '10', '64']],
    ['2⁸ = ?', ['256', '128', '64', '512']],
    ['10³ = ?', ['1000', '100', '300', '10 000']],
  ] as const) {
    if (!seen.has(text)) {
      seen.add(text);
      out.push(...neutral('math', text, [...options] as Four));
    }
  }
  return out;
}

/** More number and letter patterns for the "logic" category (language-neutral). */
export function logicNumberItems(): SeedBlitz[] {
  const r = rng(3301);
  const out: SeedBlitz[] = [];
  const seen = new Set<string>();
  const add = (seq: string, options: Four) => {
    const text = `${seq}, ?`;
    if (seen.has(text)) return;
    seen.add(text);
    out.push(...neutral('logic', text, options));
  };
  for (const [start, mult] of [
    [1, 2],
    [2, 2],
    [3, 2],
    [1, 3],
    [2, 3],
    [5, 2],
    [4, 3],
    [1, 4],
    [3, 3],
    [2, 5],
  ] as const) {
    const seq = [0, 1, 2, 3].map((i) => start * mult ** i);
    const next = start * mult ** 4;
    add(seq.join(', '), numeric(next, Math.max(3, mult * 2), r));
  }
  for (let n = 2; n <= 10; n += 1) {
    const seq = [n, n + 1, n + 2, n + 3].map((k) => k * k);
    const next = (n + 4) ** 2;
    add(seq.join(', '), numeric(next, 6, r));
  }
  for (const [a, b] of [
    [1, 2],
    [2, 3],
    [3, 5],
    [1, 3],
    [2, 5],
    [4, 1],
  ] as const) {
    const seq = [a, b, a + b, a + 2 * b, 2 * a + 3 * b, 3 * a + 5 * b];
    const next = seq[4]! + seq[5]!;
    add(seq.join(', '), numeric(next, 7, r));
  }
  for (const [a, b, c] of [
    [2, 5, 3],
    [10, 4, 2],
    [7, 3, 5],
    [20, 6, 4],
    [1, 9, 2],
  ] as const) {
    const seq = [a, a + b, a + b - c, a + 2 * b - c, a + 2 * b - 2 * c];
    const next = a + 3 * b - 2 * c;
    add(seq.join(', '), numeric(next, 5, r));
  }
  for (const [startCode, step] of [
    [65, 2],
    [65, 3],
    [66, 2],
    [67, 3],
    [70, 2],
    [69, 4],
    [80, 1],
  ] as const) {
    const seq = [0, 1, 2, 3].map((i) => String.fromCharCode(startCode + step * i));
    const next = String.fromCharCode(startCode + step * 4);
    const wrong = [1, 2, -1].map((d) => String.fromCharCode(startCode + step * 4 + d));
    add(seq.join(', '), [next, ...wrong] as Four);
  }
  return out;
}

/** Word logic: ordering, odd one out, simple deduction (uz/ru/en). */
const LOGIC_WORDS: Fact[] = [
  T(
    ['Ali Valiydan baland, Vali Samidan baland. Kim eng past?', 'Sami', 'Ali', 'Vali', 'Aniq emas'],
    ['Али выше Вали, Вали выше Сами. Кто самый низкий?', 'Сами', 'Али', 'Вали', 'Неизвестно'],
    [
      'Ali is taller than Vali, Vali is taller than Sami. Who is the shortest?',
      'Sami',
      'Ali',
      'Vali',
      'Cannot tell',
    ],
  ),
  T(
    ['Qaysi so‘z ortiqcha? Olma, nok, sabzi, uzum', 'Sabzi', 'Olma', 'Nok', 'Uzum'],
    [
      'Какое слово лишнее? Яблоко, груша, морковь, виноград',
      'Морковь',
      'Яблоко',
      'Груша',
      'Виноград',
    ],
    [
      'Which word is the odd one out? Apple, pear, carrot, grape',
      'Carrot',
      'Apple',
      'Pear',
      'Grape',
    ],
  ),
  T(
    ['Qaysi so‘z ortiqcha? Stol, stul, shkaf, mushuk', 'Mushuk', 'Stol', 'Stul', 'Shkaf'],
    ['Какое слово лишнее? Стол, стул, шкаф, кошка', 'Кошка', 'Стол', 'Стул', 'Шкаф'],
    [
      'Which word is the odd one out? Table, chair, wardrobe, cat',
      'Cat',
      'Table',
      'Chair',
      'Wardrobe',
    ],
  ),
  T(
    [
      'Qaysi so‘z ortiqcha? Toshkent, Samarqand, Parij, Buxoro',
      'Parij',
      'Toshkent',
      'Samarqand',
      'Buxoro',
    ],
    [
      'Какое слово лишнее? Ташкент, Самарканд, Париж, Бухара',
      'Париж',
      'Ташкент',
      'Самарканд',
      'Бухара',
    ],
    [
      'Which word is the odd one out? Tashkent, Samarkand, Paris, Bukhara',
      'Paris',
      'Tashkent',
      'Samarkand',
      'Bukhara',
    ],
  ),
  T(
    ['Dushanba, seshanba, … Keyingi kun qaysi?', 'Chorshanba', 'Payshanba', 'Juma', 'Yakshanba'],
    ['Понедельник, вторник, … Какой следующий день?', 'Среда', 'Четверг', 'Пятница', 'Воскресенье'],
    ['Monday, Tuesday, … Which day comes next?', 'Wednesday', 'Thursday', 'Friday', 'Sunday'],
  ),
  T(
    [
      'Bugun juma bo‘lsa, ertadan keyingi kun qaysi?',
      'Yakshanba',
      'Shanba',
      'Dushanba',
      'Payshanba',
    ],
    [
      'Если сегодня пятница, то какой день послезавтра?',
      'Воскресенье',
      'Суббота',
      'Понедельник',
      'Четверг',
    ],
    [
      'If today is Friday, what day is the day after tomorrow?',
      'Sunday',
      'Saturday',
      'Monday',
      'Thursday',
    ],
  ),
  T(
    [
      'Otam 40 yoshda, men 10 yoshdaman. 5 yildan keyin otam mendan necha yosh katta?',
      '30',
      '35',
      '25',
      '40',
    ],
    [
      'Папе 40 лет, мне 10. Насколько папа старше меня через 5 лет?',
      'На 30',
      'На 35',
      'На 25',
      'На 40',
    ],
    ['Dad is 40, I am 10. In 5 years, how much older is Dad than me?', '30', '35', '25', '40'],
  ),
  T(
    ['Qutida 3 ta qizil va 5 ta ko‘k to‘p bor. Hammasi nechta?', '8', '15', '2', '35'],
    ['В коробке 3 красных и 5 синих мячей. Сколько всего?', '8', '15', '2', '35'],
    ['A box has 3 red and 5 blue balls. How many in total?', '8', '15', '2', '35'],
  ),
  T(
    [
      'Soat 3:00 da 3 marta jiringlaydi (3 soniyada). 6 marta necha soniyada jiringlaydi (zarbalar orasi bir xil)?',
      '7,5 soniya',
      '6 soniya',
      '9 soniya',
      '3 soniya',
    ],
    [
      'Часы бьют 3 раза за 3 секунды (3:00). За сколько секунд они пробьют 6 раз?',
      '7,5 секунд',
      '6 секунд',
      '9 секунд',
      '3 секунды',
    ],
    [
      'A clock strikes 3 times in 3 seconds at 3:00. How long does it take to strike 6 times?',
      '7.5 seconds',
      '6 seconds',
      '9 seconds',
      '3 seconds',
    ],
  ),
  T(
    [
      'Bir kilogramm paxta va bir kilogramm temir — qaysi og‘irroq?',
      'Teng',
      'Temir',
      'Paxta',
      'Aniq emas',
    ],
    [
      'Что тяжелее: килограмм ваты или килограмм железа?',
      'Одинаково',
      'Железо',
      'Вата',
      'Неизвестно',
    ],
    [
      'Which is heavier: a kilo of cotton or a kilo of iron?',
      'The same',
      'Iron',
      'Cotton',
      'Cannot tell',
    ],
  ),
  T(
    [
      'Agar barcha mushuklar hayvon va Mursik mushuk bo‘lsa, Mursik…',
      'hayvon',
      'it',
      'qush',
      'baliq',
    ],
    [
      'Если все кошки — животные, а Мурзик — кошка, то Мурзик…',
      'животное',
      'собака',
      'птица',
      'рыба',
    ],
    [
      'If all cats are animals and Tom is a cat, then Tom is…',
      'an animal',
      'a dog',
      'a bird',
      'a fish',
    ],
  ),
  T(
    ['Qaysi son juft? 17, 23, 38, 51', '38', '17', '23', '51'],
    ['Какое число чётное? 17, 23, 38, 51', '38', '17', '23', '51'],
    ['Which number is even? 17, 23, 38, 51', '38', '17', '23', '51'],
  ),
  T(
    ['Qaysi son tub (faqat 1 ga va o‘ziga bo‘linadi)?', '13', '15', '21', '27'],
    ['Какое число простое?', '13', '15', '21', '27'],
    ['Which number is prime?', '13', '15', '21', '27'],
  ),
  T(
    ['Uchburchakning ichki burchaklari yig‘indisi necha gradus?', '180', '90', '360', '270'],
    ['Чему равна сумма углов треугольника (в градусах)?', '180', '90', '360', '270'],
    ['What is the sum of the angles of a triangle (in degrees)?', '180', '90', '360', '270'],
  ),
  T(
    ['Kvadratning 4 ta tomoni 5 sm. Perimetri qancha?', '20 sm', '25 sm', '10 sm', '15 sm'],
    ['Сторона квадрата 5 см. Чему равен периметр?', '20 см', '25 см', '10 см', '15 см'],
    ['A square has sides of 5 cm. What is its perimeter?', '20 cm', '25 cm', '10 cm', '15 cm'],
  ),
  T(
    ['Kvadratning tomoni 6 sm. Yuzi qancha?', '36 sm²', '24 sm²', '12 sm²', '18 sm²'],
    ['Сторона квадрата 6 см. Чему равна площадь?', '36 см²', '24 см²', '12 см²', '18 см²'],
    ['A square has sides of 6 cm. What is its area?', '36 cm²', '24 cm²', '12 cm²', '18 cm²'],
  ),
  T(
    [
      '5 ta mushuk 5 ta sichqonni 5 daqiqada tutadi. 100 ta mushuk 100 ta sichqonni necha daqiqada tutadi?',
      '5 daqiqa',
      '100 daqiqa',
      '20 daqiqa',
      '1 daqiqa',
    ],
    [
      '5 кошек ловят 5 мышей за 5 минут. За сколько минут 100 кошек поймают 100 мышей?',
      'За 5 минут',
      'За 100 минут',
      'За 20 минут',
      'За 1 минуту',
    ],
    [
      '5 cats catch 5 mice in 5 minutes. How long do 100 cats take to catch 100 mice?',
      '5 minutes',
      '100 minutes',
      '20 minutes',
      '1 minute',
    ],
  ),
  T(
    [
      'Yo‘lda 2 ta ota va 2 ta o‘g‘il ketmoqda, hammasi 3 kishi. Bu qanday bo‘lishi mumkin?',
      'Bobo, ota, o‘g‘il',
      'Mumkin emas',
      'Ikkita ota-bola va bitta begona',
      'Hisob xato',
    ],
    [
      'Идут 2 отца и 2 сына, всего 3 человека. Как так?',
      'Дед, отец и сын',
      'Невозможно',
      'Две пары и один чужой',
      'Ошибка в счёте',
    ],
    [
      'Two fathers and two sons walk together, but there are only 3 people. How?',
      'Grandfather, father and son',
      'Impossible',
      'Two pairs and a stranger',
      'A counting mistake',
    ],
  ),
  T(
    ['Qaysi biri keyingi harf? A, C, E, G, ?', 'I', 'H', 'J', 'K'],
    ['Какая буква следующая? A, C, E, G, ?', 'I', 'H', 'J', 'K'],
    ['Which letter comes next? A, C, E, G, ?', 'I', 'H', 'J', 'K'],
  ),
  T(
    ['Soat strelkalari 6:00 da qanday burchak hosil qiladi?', '180°', '90°', '120°', '60°'],
    ['Какой угол образуют стрелки часов в 6:00?', '180°', '90°', '120°', '60°'],
    ['What angle do the clock hands make at 6:00?', '180°', '90°', '120°', '60°'],
  ),
];

export function logicWordItems(): SeedBlitz[] {
  return factsToItems('logic', LOGIC_WORDS);
}
