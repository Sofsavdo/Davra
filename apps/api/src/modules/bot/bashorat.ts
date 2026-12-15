import { createHash } from 'node:crypto';
import { type BotLocale, botText } from './bot.messages';

/**
 * "2027 bashorat" (owner request 2026-12-15, docs/open-questions.md Q119): a light New Year game for
 * groups. `/bashorat` gives each person one playful, always-positive prediction per day. The answer is
 * derived from the Telegram id and the Tashkent date, so asking again the same day gives the same
 * answer (no rerolling, no spam) and tomorrow brings a new one. No database rows, no prizes, no stakes.
 */

/** The last Tashkent day the command answers with a prediction (TODO(Q119): owner to confirm). */
export const BASHORAT_LAST_DAY = '2027-01-14';

/** Telegram allows 20 messages a minute per group; this leaves room for challenge cards. */
export const BASHORAT_GROUP_POSTS_PER_MINUTE = 12;

/** Every locale has the same number of lines, so a person gets the same prediction in any language. */
export const BASHORAT_LINES: Record<
  BotLocale,
  { main: string[]; months: string[]; words: string[] }
> = {
  uz: {
    main: [
      'Yangi do‘stlar ko‘payadi, ulardan biri hayotingizni yaxshi tomonga o‘zgartiradi.',
      'Uzoq kutgan sayohatingiz nihoyat amalga oshadi.',
      'Yangi bir ko‘nikmani o‘rganib, hammani hayron qoldirasiz.',
      'Siz pishirgan palovni butun mahalla maqtaydi.',
      'Kutilmagan yaxshi xabar eshigingizni qoqadi.',
      'Qo‘lingizga olgan ishingiz oxiriga yetadi.',
      'Ko‘p kulasiz: yil hazil va quvnoq kunlarga to‘la bo‘ladi.',
      'Oilangiz bilan eng yoqimli kunlaringizni o‘tkazasiz.',
      'Kimdir sizni hamma oldida chin dildan maqtaydi.',
      'Ingliz tilida bemalol gaplasha boshlaysiz.',
      'Telefoningiz kamroq, kitobingiz ko‘proq bo‘ladi.',
      'Eski orzuingizni eslab, unga birinchi qadamni qo‘yasiz.',
      'Do‘stlaringiz sizni guruhning eng quvnog‘i deb tan oladi.',
      'Erta turishni o‘rganasiz va kunlaringiz uzun bo‘lib qoladi.',
      'Yangi shaharga borib, uni yaxshi ko‘rib qolasiz.',
      'Kimdir sizga kutilmagan sovg‘a beradi.',
      'Bir o‘yinda yoki musobaqada birinchi bo‘lasiz.',
      'Sport bilan do‘stlashasiz va o‘zingizni yengil his qilasiz.',
      'Bergan maslahatingiz kimningdir yilini o‘zgartiradi.',
      'Ko‘pdan ko‘rmagan do‘stingiz bilan qayta uchrashasiz.',
      'Eng qiziq suhbatlar sizdan boshlanadi.',
      'Yil oxirida o‘zingizdan faxrlanasiz.',
      'Yangi qiziqish topasiz va unga mehr qo‘yasiz.',
      'Har oyingiz bitta kichik g‘alaba bilan yakunlanadi.',
    ],
    months: [
      'yanvar',
      'fevral',
      'mart',
      'aprel',
      'may',
      'iyun',
      'iyul',
      'avgust',
      'sentabr',
      'oktabr',
      'noyabr',
      'dekabr',
    ],
    words: [
      'Omad',
      'Do‘stlik',
      'Quvonch',
      'Sabr',
      'Kashfiyot',
      'Sayohat',
      'Ilhom',
      'Kuch',
      'Mehr',
      'G‘alaba',
      'Tinchlik',
      'O‘sish',
      'Jasorat',
      'Baraka',
      'Kulgu',
      'Orzu',
    ],
  },
  ru: {
    main: [
      'Появятся новые друзья, и один из них изменит вашу жизнь к лучшему.',
      'Путешествие, которого вы давно ждали, наконец состоится.',
      'Вы освоите новый навык и всех удивите.',
      'Ваш плов будет хвалить вся махалля.',
      'В вашу дверь постучит неожиданная хорошая новость.',
      'Дело, за которое вы возьмётесь, будет доведено до конца.',
      'Вы будете много смеяться: год будет полон шуток и весёлых дней.',
      'Вы проведёте самые тёплые дни с семьёй.',
      'Кто-то искренне похвалит вас при всех.',
      'Вы начнёте свободно говорить по-английски.',
      'Меньше телефона, больше книг.',
      'Вы вспомните старую мечту и сделаете к ней первый шаг.',
      'Друзья признают вас самым весёлым в компании.',
      'Вы научитесь вставать рано, и дни станут длиннее.',
      'Вы съездите в новый город и полюбите его.',
      'Кто-то сделает вам неожиданный подарок.',
      'Вы займёте первое место в игре или соревновании.',
      'Вы подружитесь со спортом и почувствуете лёгкость.',
      'Ваш совет изменит чей-то год.',
      'Вы снова встретитесь с другом, которого давно не видели.',
      'Самые интересные разговоры будут начинаться с вас.',
      'В конце года вы будете гордиться собой.',
      'Вы найдёте новое увлечение и полюбите его.',
      'Каждый месяц будет заканчиваться маленькой победой.',
    ],
    months: [
      'январь',
      'февраль',
      'март',
      'апрель',
      'май',
      'июнь',
      'июль',
      'август',
      'сентябрь',
      'октябрь',
      'ноябрь',
      'декабрь',
    ],
    words: [
      'Удача',
      'Дружба',
      'Радость',
      'Терпение',
      'Открытие',
      'Путешествие',
      'Вдохновение',
      'Сила',
      'Доброта',
      'Победа',
      'Спокойствие',
      'Рост',
      'Смелость',
      'Изобилие',
      'Смех',
      'Мечта',
    ],
  },
  en: {
    main: [
      'New friends are coming, and one of them will change your life for the better.',
      'The trip you have waited for so long finally happens.',
      'You learn a new skill and surprise everyone.',
      'The whole neighbourhood praises your plov.',
      'Unexpected good news knocks on your door.',
      'The project you take on gets finished.',
      'You laugh a lot: the year is full of jokes and happy days.',
      'You spend your warmest days with your family.',
      'Someone praises you sincerely in front of everyone.',
      'You start speaking English with ease.',
      'Less phone, more books.',
      'You remember an old dream and take the first step towards it.',
      'Your friends name you the funniest one in the group.',
      'You learn to get up early and your days get longer.',
      'You visit a new city and fall in love with it.',
      'Someone gives you an unexpected present.',
      'You come first in a game or a contest.',
      'You make friends with sport and feel light.',
      'Your advice changes someone’s year.',
      'You meet a friend you have not seen for a long time.',
      'The best conversations start with you.',
      'At the end of the year you are proud of yourself.',
      'You find a new hobby and love it.',
      'Every month ends with a small win.',
    ],
    months: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    words: [
      'Luck',
      'Friendship',
      'Joy',
      'Patience',
      'Discovery',
      'Travel',
      'Inspiration',
      'Strength',
      'Kindness',
      'Victory',
      'Calm',
      'Growth',
      'Courage',
      'Plenty',
      'Laughter',
      'Dream',
    ],
  },
};

export interface BashoratPick {
  main: number;
  month: number;
  word: number;
}

/** The calendar day in Tashkent as YYYY-MM-DD (the day boundary players see). */
export function tashkentDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Same person + same day → same prediction; a new day → a new one. */
export function pickBashorat(telegramId: number, day: string): BashoratPick {
  const digest = createHash('sha256').update(`bashorat:${telegramId}:${day}`).digest();
  const { main, months, words } = BASHORAT_LINES.uz;
  return {
    main: digest.readUInt16BE(0) % main.length,
    month: digest[2]! % months.length,
    word: digest[3]! % words.length,
  };
}

/** First name only, trimmed, so a long name cannot crowd the message. Sent as plain text. */
export function shortName(firstName: string | undefined): string {
  const name = (firstName ?? '').replace(/\s+/g, ' ').trim();
  return Array.from(name).slice(0, 32).join('') || '🙂';
}

export function bashoratText(locale: BotLocale, name: string, pick: BashoratPick): string {
  const lines = BASHORAT_LINES[locale];
  return [
    botText(locale, 'bashoratHeader', { name }),
    '',
    `✨ ${lines.main[pick.main]!}`,
    botText(locale, 'bashoratLuckyMonth', { month: lines.months[pick.month]! }),
    botText(locale, 'bashoratWord', { word: lines.words[pick.word]! }),
    '',
    botText(locale, 'bashoratFooter'),
  ].join('\n');
}
