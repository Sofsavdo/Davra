import { type PrismaClient } from '../generated/prisma/client';

interface Seed {
  code: string;
  kind: 'greeting' | 'result' | 'recap';
  seasonCode?: string;
  names: { uz: string; ru: string; en: string };
  style: { from: string; to: string; accent: string; emoji: string };
  unlock: Record<string, unknown>;
}

const free = { type: 'free' };

/** Built-in templates (TZ 4.3): a few free ones, the rest opened by a level, friends or a streak. */
const SEEDS: Seed[] = [
  {
    code: 'g_blue',
    kind: 'greeting',
    names: { uz: 'Moviy tong', ru: 'Синий рассвет', en: 'Blue dawn' },
    style: { from: '#1e3a8a', to: '#7c3aed', accent: '#ffffff', emoji: '🎉' },
    unlock: free,
  },
  {
    code: 'g_sunset',
    kind: 'greeting',
    names: { uz: 'Shom nuri', ru: 'Закат', en: 'Sunset' },
    style: { from: '#be123c', to: '#f59e0b', accent: '#fff7ed', emoji: '🌅' },
    unlock: free,
  },
  {
    code: 'g_green',
    kind: 'greeting',
    names: { uz: 'Yashil bog‘', ru: 'Зелёный сад', en: 'Green garden' },
    style: { from: '#065f46', to: '#10b981', accent: '#ecfdf5', emoji: '🌿' },
    unlock: free,
  },
  {
    code: 'g_rose',
    kind: 'greeting',
    names: { uz: 'Atirgul', ru: 'Роза', en: 'Rose' },
    style: { from: '#9d174d', to: '#f472b6', accent: '#fff1f2', emoji: '🌸' },
    unlock: free,
  },
  {
    code: 'g_gold',
    kind: 'greeting',
    names: { uz: 'Oltin', ru: 'Золото', en: 'Gold' },
    style: { from: '#92400e', to: '#fbbf24', accent: '#fffbeb', emoji: '✨' },
    unlock: { type: 'level', level: 3 },
  },
  {
    code: 'g_silver',
    kind: 'greeting',
    names: { uz: 'Kumush', ru: 'Серебро', en: 'Silver' },
    style: { from: '#334155', to: '#94a3b8', accent: '#f8fafc', emoji: '🥈' },
    unlock: { type: 'friends', count: 3 },
  },
  {
    code: 'g_royal',
    kind: 'greeting',
    names: { uz: 'Shohona', ru: 'Королевский', en: 'Royal' },
    style: { from: '#3b0764', to: '#c026d3', accent: '#fdf4ff', emoji: '👑' },
    unlock: { type: 'friends', count: 10 },
  },
  {
    code: 'g_diamond',
    kind: 'greeting',
    names: { uz: 'Olmos', ru: 'Алмаз', en: 'Diamond' },
    style: { from: '#0c4a6e', to: '#22d3ee', accent: '#ecfeff', emoji: '💎' },
    unlock: { type: 'friends', count: 25 },
  },
  {
    code: 'g_flame',
    kind: 'greeting',
    names: { uz: 'Alanga', ru: 'Пламя', en: 'Flame' },
    style: { from: '#7f1d1d', to: '#f97316', accent: '#fff7ed', emoji: '🔥' },
    unlock: { type: 'streak', milestone: 7 },
  },
  {
    code: 'g_birthday',
    kind: 'greeting',
    names: { uz: 'Tug‘ilgan kun', ru: 'День рождения', en: 'Birthday' },
    style: { from: '#6d28d9', to: '#f472b6', accent: '#fdf4ff', emoji: '🎂' },
    unlock: free,
  },
  {
    code: 'g_new_year',
    kind: 'greeting',
    seasonCode: 'new_year_2027',
    names: { uz: 'Yangi yil', ru: 'Новый год', en: 'New Year' },
    style: { from: '#7f1d1d', to: '#166534', accent: '#fef3c7', emoji: '🎄' },
    unlock: free,
  },
  {
    code: 'g_new_year_star',
    kind: 'greeting',
    seasonCode: 'new_year_2027',
    names: { uz: 'Yangi yil yulduzi', ru: 'Новогодняя звезда', en: 'New Year star' },
    style: { from: '#1e1b4b', to: '#facc15', accent: '#fffbeb', emoji: '⭐' },
    unlock: { type: 'level', level: 3 },
  },
  {
    code: 'g_navruz',
    kind: 'greeting',
    seasonCode: 'navruz_2027',
    names: { uz: 'Navro‘z', ru: 'Навруз', en: 'Navruz' },
    style: { from: '#14532d', to: '#84cc16', accent: '#fefce8', emoji: '🌷' },
    unlock: free,
  },
  {
    code: 'g_navruz_table',
    kind: 'greeting',
    seasonCode: 'navruz_2027',
    names: { uz: 'Navro‘z dasturxoni', ru: 'Стол Навруза', en: 'Navruz table' },
    style: { from: '#713f12', to: '#65a30d', accent: '#fffbeb', emoji: '🍲' },
    unlock: { type: 'friends', count: 3 },
  },
  {
    code: 'recap_default',
    kind: 'recap',
    names: { uz: 'Mavsum yakuni', ru: 'Итоги сезона', en: 'Season recap' },
    style: { from: '#0f172a', to: '#7c3aed', accent: '#f5f3ff', emoji: '🎬' },
    unlock: free,
  },
  {
    code: 'r_blue',
    kind: 'result',
    names: { uz: 'Moviy', ru: 'Синий', en: 'Blue' },
    style: { from: '#1e3a8a', to: '#2563eb', accent: '#ffffff', emoji: '🏁' },
    unlock: free,
  },
  {
    code: 'r_violet',
    kind: 'result',
    names: { uz: 'Binafsha', ru: 'Фиолетовый', en: 'Violet' },
    style: { from: '#4c1d95', to: '#a855f7', accent: '#faf5ff', emoji: '⚡' },
    unlock: free,
  },
  {
    code: 'r_teal',
    kind: 'result',
    names: { uz: 'Moviy-yashil', ru: 'Бирюзовый', en: 'Teal' },
    style: { from: '#134e4a', to: '#2dd4bf', accent: '#f0fdfa', emoji: '🎯' },
    unlock: free,
  },
  {
    code: 'r_fire',
    kind: 'result',
    names: { uz: 'Olov', ru: 'Огонь', en: 'Fire' },
    style: { from: '#7f1d1d', to: '#ef4444', accent: '#fef2f2', emoji: '🔥' },
    unlock: { type: 'streak', milestone: 3 },
  },
  {
    code: 'r_night',
    kind: 'result',
    names: { uz: 'Tun', ru: 'Ночь', en: 'Night' },
    style: { from: '#0f172a', to: '#475569', accent: '#e2e8f0', emoji: '🌙' },
    unlock: { type: 'friends', count: 3 },
  },
  {
    code: 'r_gold',
    kind: 'result',
    names: { uz: 'Oltin kubok', ru: 'Золотой кубок', en: 'Gold cup' },
    style: { from: '#78350f', to: '#facc15', accent: '#fffbeb', emoji: '🏆' },
    unlock: { type: 'level', level: 5 },
  },
];

/** Adds missing templates only; an admin's edits to existing ones are never overwritten. */
export async function seedCards(prisma: PrismaClient): Promise<number> {
  const result = await prisma.cardTemplate.createMany({
    data: SEEDS.map((s, i) => ({
      code: s.code,
      kind: s.kind,
      names: s.names,
      style: s.style,
      unlock: s.unlock as never,
      seasonCode: s.seasonCode ?? null,
      sort: i,
    })),
    skipDuplicates: true,
  });
  return result.count;
}
