// Text normalization for the moderation filter (TZ 7.1): Uzbek Cyrillic/Russian → Latin
// transliteration and common character substitutions, so "сука", "suka" and "$uk@" match the same entry.

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  қ: 'q',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ў: 'o',
  ф: 'f',
  х: 'x',
  ҳ: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

const LOOKALIKES: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
  '|': 'i',
};

/** Lower-cases, removes accents and apostrophes, transliterates Cyrillic and maps look-alike symbols. */
export function toLatinSkeleton(text: string): string {
  const lower = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  let out = '';
  for (const ch of lower) {
    if (ch in CYRILLIC_TO_LATIN) out += CYRILLIC_TO_LATIN[ch];
    else if (ch in LOOKALIKES) out += LOOKALIKES[ch];
    else if (/[‘’ʻʼ'`]/.test(ch))
      continue; // o‘ / g‘ apostrophes
    else out += ch;
  }
  return out;
}

/** Skeleton with everything except letters removed and repeated letters collapsed ("suuuka" → "suka"). */
export function toCompactSkeleton(text: string): string {
  return toLatinSkeleton(text)
    .replace(/[^a-z]/g, '')
    .replace(/(.)\1+/g, '$1');
}

/** Words of the Latin skeleton, for whole-word matches of short entries. */
export function toWords(text: string): string[] {
  return toLatinSkeleton(text)
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((w) => w.replace(/(.)\1+/g, '$1'));
}
