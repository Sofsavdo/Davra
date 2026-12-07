import { STEM_ENTRIES, WORD_ENTRIES } from './dictionary';
import { toCompactSkeleton, toWords } from './normalize';

export type FilterReason = 'empty' | 'too_long' | 'profanity' | 'link' | 'phone' | 'spam';

export type FilterResult = { ok: true; text: string } | { ok: false; reasons: FilterReason[] };

export interface FilterOptions {
  maxLength: number;
  /** Names and letters must not carry contacts; some admin texts may. */
  allowLinks?: boolean;
  allowPhones?: boolean;
  /** Admin-editable additions from `word_filters` (TZ 7.1), already normalized by WordFilterService. */
  extra?: ExtraTerms;
}

export interface ExtraTerms {
  stems: readonly string[];
  words: readonly string[];
}

/** One character 8+ times in a row, or the same word 5+ times: flooding, not writing. */
const REPEATED_CHAR_RE = /(.)\1{7,}/u;
const REPEATED_WORD_LIMIT = 5;

export function looksLikeSpam(text: string): boolean {
  if (REPEATED_CHAR_RE.test(text)) return true;
  const counts = new Map<string, number>();
  for (const word of toWords(text)) {
    const n = (counts.get(word) ?? 0) + 1;
    if (n >= REPEATED_WORD_LIMIT && word.length > 1) return true;
    counts.set(word, n);
  }
  return false;
}

const LINK_RE =
  /(https?:\/\/|www\.|t\.me\/|@[a-z0-9_]{4,}|\b[a-z0-9-]{2,}\.(uz|ru|com|net|org|me|io|app|info)\b)/i;
// 7+ digits, allowing spaces, dashes, dots and brackets between them (phone numbers).
const PHONE_RE = /(\+?\d[\s\-().]*){7,}/;

// Control characters, zero-width characters and bidi overrides (used to hide words from filters).
// eslint-disable-next-line no-control-regex -- matching control characters is the point here
const INVISIBLE_RE = /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;

/** Collapses whitespace and strips control characters before any check. */
export function cleanText(input: string): string {
  return input.replace(INVISIBLE_RE, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Basic synchronous filter used for every user-written text (TZ 7.1). It never mutates
 * meaning: it either accepts the cleaned text or returns the reasons for rejection.
 */
export function filterText(input: string, options: FilterOptions): FilterResult {
  const text = cleanText(input);
  const reasons: FilterReason[] = [];
  if (text.length === 0) reasons.push('empty');
  if ([...text].length > options.maxLength) reasons.push('too_long');
  if (!options.allowLinks && LINK_RE.test(text)) reasons.push('link');
  if (!options.allowPhones && PHONE_RE.test(text)) reasons.push('phone');
  if (containsProfanity(text, options.extra)) reasons.push('profanity');
  if (looksLikeSpam(text)) reasons.push('spam');
  return reasons.length === 0 ? { ok: true, text } : { ok: false, reasons };
}

export function containsProfanity(text: string, extra?: ExtraTerms): boolean {
  const compact = toCompactSkeleton(text);
  if (STEM_ENTRIES.some((stem) => compact.includes(stem))) return true;
  if (extra?.stems.some((stem) => compact.includes(stem))) return true;
  const words = new Set(toWords(text));
  return (
    WORD_ENTRIES.some((w) => words.has(w)) || (extra?.words.some((w) => words.has(w)) ?? false)
  );
}
