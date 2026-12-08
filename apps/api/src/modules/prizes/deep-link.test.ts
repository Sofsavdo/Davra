import { describe, expect, it } from 'vitest';
import { buildActivationUrl } from './deep-link';

describe('buildActivationUrl (TZ 6.2)', () => {
  it('puts the encoded code into the template', () => {
    expect(buildActivationUrl('https://sellzen.uz/activate?code={code}', 'AB 1&x')).toBe(
      'https://sellzen.uz/activate?code=AB%201%26x',
    );
    expect(buildActivationUrl('https://t.me/Sellzenbot?start={code}', 'K9')).toBe(
      'https://t.me/Sellzenbot?start=K9',
    );
  });
  it('refuses missing, non-https or placeholder-less templates', () => {
    expect(buildActivationUrl(null, 'K9')).toBeNull();
    expect(buildActivationUrl('http://x.test/{code}', 'K9')).toBeNull();
    expect(buildActivationUrl('javascript:alert({code})', 'K9')).toBeNull();
    expect(buildActivationUrl('https://x.test/nocode', 'K9')).toBeNull();
  });
});
