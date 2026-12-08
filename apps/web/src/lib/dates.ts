// Browsers ship thin Uzbek (uz-Latn) date data ("2026 M12 13"), so Uzbek dates are spelled here.
const UZ_MONTHS = [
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
];

const pad = (n: number) => String(n).padStart(2, '0');

/** "13-dekabr, 16:00" in Uzbek; the platform's medium date + short time in other languages. */
export function formatDateTime(date: Date, locale: string): string {
  if (locale === 'uz') {
    return `${date.getDate()}-${UZ_MONTHS[date.getMonth()]}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** "13-dekabr 2026" in Uzbek; medium date elsewhere. */
export function formatDate(date: Date, locale: string): string {
  if (locale === 'uz')
    return `${date.getDate()}-${UZ_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}
