import { describe, expect, it } from 'vitest';
import { personalize } from './personalize';

describe('personalize', () => {
  it('puts the author name into the question', () => {
    expect(personalize('{name} fastfuddan nimani tanlaydi?', 'G‘ayratjon')).toBe(
      'G‘ayratjon fastfuddan nimani tanlaydi?',
    );
  });
  it('leaves old first-person texts untouched', () => {
    expect(personalize('Pitsa yoki burger?', 'Ali')).toBe('Pitsa yoki burger?');
  });
});
