// Seed dictionary of abusive words for the basic filter (TZ 7.1). Entries are Latin skeletons
// (see normalize.ts), so Cyrillic and Latin spellings are covered by one entry.
// M4 moves this list to the admin-editable `word_filters` table; moderators extend it there.

/** Matched anywhere inside the compact skeleton (long, unambiguous stems). */
export const STEM_ENTRIES: readonly string[] = [
  // en
  'fuck',
  'bitch',
  'cunt',
  'whore',
  'nigger',
  'faggot',
  'motherfuck',
  // ru (transliterated)
  'xuy',
  'xui',
  'pizd',
  'ebat',
  'ebal',
  'eban',
  'blyad',
  'mudak',
  'pidor',
  'pidar',
  'gandon',
  'shlyux',
  'zalup',
  // uz
  'jalab',
  'qanjiq',
  'onangni',
  'ammang',
  'skay',
  'sikay',
  'qotoq',
  'xezalak',
  'haromi',
];

/** Matched only as whole words (short entries that appear inside innocent words). */
export const WORD_ENTRIES: readonly string[] = [
  'shit',
  'suka',
  'blya',
  'bla',
  'sik',
  'dalbayob',
  'dolboyob',
  'xunasa',
];
