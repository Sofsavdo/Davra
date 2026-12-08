import { LOCALES } from '@davra/shared';

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const MAX_TEXT = 200;
export const MAX_XP = 1000;

export type Texts = { uz: string; ru?: string; en?: string };
export type Phase = 'open' | 'closed' | 'resolved' | 'cancelled';

/** Picks the text in the viewer's language; Uzbek is always present. */
export function localized(texts: unknown, lang: string): string {
  const t = (texts ?? {}) as Record<string, string | undefined>;
  return (LOCALES as readonly string[]).includes(lang) && t[lang] ? t[lang]! : (t.uz ?? '');
}

/** "closed" is derived: the deadline passed but the admin has not named the result yet. */
export function phaseOf(status: string, closesAt: Date, now: Date): Phase {
  if (status === 'resolved') return 'resolved';
  if (status === 'cancelled') return 'cancelled';
  return closesAt.getTime() > now.getTime() ? 'open' : 'closed';
}

/** Trims and validates one multi-language text; returns null when it is unusable. */
export function cleanTexts(raw: unknown): Texts | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const lang of LOCALES) {
    const v = src[lang];
    if (typeof v !== 'string') continue;
    const trimmed = v.trim().replace(/\s+/g, ' ');
    if (trimmed.length > MAX_TEXT) return null;
    if (trimmed) out[lang] = trimmed;
  }
  return out.uz ? (out as Texts) : null;
}
