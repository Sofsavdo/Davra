import { LOCALES } from '@davra/shared';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import ru from '../../messages/ru.json';
import uz from '../../messages/uz.json';

const dictionaries: Record<string, unknown> = { uz, ru, en };

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => flattenKeys(v, prefix ? `${prefix}.${k}` : k));
}

describe('translation dictionaries', () => {
  const reference = flattenKeys(uz).sort();

  it.each(LOCALES)('%s has exactly the same keys as uz', (locale) => {
    expect(flattenKeys(dictionaries[locale]).sort()).toEqual(reference);
  });

  it.each(LOCALES)('%s has no empty strings', (locale) => {
    const empty = flattenKeys(dictionaries[locale]).filter((key) => {
      const v = key
        .split('.')
        .reduce<unknown>(
          (acc, part) => (acc as Record<string, unknown>)[part],
          dictionaries[locale],
        );
      return typeof v === 'string' && v.trim() === '';
    });
    expect(empty).toEqual([]);
  });
});
