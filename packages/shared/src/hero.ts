/** Profile hero: the person picks one, its outfit follows the XP rank. */
export const HERO_GENDERS = ['male', 'female'] as const;
export type HeroGender = (typeof HERO_GENDERS)[number];
