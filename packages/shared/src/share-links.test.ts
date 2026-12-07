import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { nextTier, tierFor } from './biz.js';
import { decodeStartParam, encodeStartParam, generatePublicId, isPublicId } from './share-links.js';

const id = () => generatePublicId((n) => randomBytes(n));

describe('public ids', () => {
  it('are 10 base62 characters', () => {
    for (let i = 0; i < 200; i++) expect(isPublicId(id())).toBe(true);
  });
});

describe('start param codec (TZ 3.2)', () => {
  it('round-trips a full payload within 64 characters', () => {
    const payload = { kind: 'quiz', objectId: id(), refUserId: id(), src: 'instagram' } as const;
    const encoded = encodeStartParam(payload);
    expect(encoded.length).toBeLessThanOrEqual(64);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeStartParam(encoded)).toEqual(payload);
  });

  it('supports object-only and source-without-ref payloads', () => {
    const objectId = id();
    expect(decodeStartParam(encodeStartParam({ kind: 'letter_box', objectId }))).toEqual({
      kind: 'letter_box',
      objectId,
    });
    expect(decodeStartParam(encodeStartParam({ kind: 'duel', objectId, src: 'group' }))).toEqual({
      kind: 'duel',
      objectId,
      src: 'group',
    });
  });

  it('rejects garbage without throwing', () => {
    for (const bad of [
      '',
      'x_123',
      't_short',
      't_Ab3dE5fG7h_bad',
      't_Ab3dE5fG7h__z',
      'link_abc',
      'a'.repeat(65),
      't_Ab3dE5fG7h!',
    ]) {
      expect(decodeStartParam(bad)).toBeNull();
    }
  });
});

describe('friend tiers (TZ 2.3)', () => {
  it.each([
    [0, 'none', { tier: 'silver', remaining: 3 }],
    [2, 'none', { tier: 'silver', remaining: 1 }],
    [3, 'silver', { tier: 'gold', remaining: 7 }],
    [10, 'gold', { tier: 'diamond', remaining: 15 }],
    [25, 'diamond', null],
  ] as const)('%i friends → %s', (friends, tier, next) => {
    expect(tierFor(friends)).toBe(tier);
    expect(nextTier(friends)).toEqual(next);
  });
});
