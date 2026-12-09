import type { SeedBlitz } from './blitz-questions';

/** `[question, correct, wrong1, wrong2, wrong3]` in one language. */
export type Tup = [string, string, string, string, string];
/** The same fact in uz, ru and en. */
export type Fact = Record<'uz' | 'ru' | 'en', Tup>;

/** One fact in three languages. */
export const T = (uz: Tup, ru: Tup, en: Tup): Fact => ({ uz, ru, en });

/** A fact whose four options are the same in every language (names, numbers). */
export const N = (
  uz: string,
  ru: string,
  en: string,
  ...o: [string, string, string, string]
): Fact => ({
  uz: [uz, ...o],
  ru: [ru, ...o],
  en: [en, ...o],
});

export function factsToItems(category: string, facts: Fact[], level?: string): SeedBlitz[] {
  const out: SeedBlitz[] = [];
  for (const f of facts) {
    for (const lang of ['uz', 'ru', 'en'] as const) {
      const [text, ...options] = f[lang];
      out.push({
        category,
        ...(level ? { level } : {}),
        lang,
        text,
        options: options as SeedBlitz['options'],
      });
    }
  }
  return out;
}
