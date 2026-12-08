/** A localised name from an API `names` map; never falls back to the technical code. */
export function pickName(names: Record<string, string> | undefined, locale: string): string {
  if (!names) return '';
  return names[locale] ?? names.uz ?? Object.values(names)[0] ?? '';
}
