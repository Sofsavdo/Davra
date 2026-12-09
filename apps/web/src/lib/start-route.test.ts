import { encodeStartParam } from '@davra/shared';
import { describe, expect, it } from 'vitest';
import { startParamRoute } from './start-route';

const ID = 'Ab3dE5fG7h';
const REF = 'Zx9yW8vU7t';

describe('startParamRoute (TZ 3.2)', () => {
  it('opens a friend test with ref and src, never behind a gate', () => {
    const raw = encodeStartParam({ kind: 'quiz', objectId: ID, refUserId: REF, src: 'instagram' });
    expect(startParamRoute(raw)).toBe(`/q/${ID}?ref=${REF}&src=instagram`);
  });

  it('defaults the source to telegram', () => {
    expect(startParamRoute(encodeStartParam({ kind: 'quiz', objectId: ID }))).toBe(
      `/q/${ID}?src=telegram`,
    );
  });

  it('opens letter boxes, duels and group challenges like the bot does', () => {
    expect(startParamRoute(encodeStartParam({ kind: 'letter_box', objectId: ID }))).toMatch(
      /^\/l\//,
    );
    expect(startParamRoute(encodeStartParam({ kind: 'duel', objectId: ID }))).toMatch(/^\/d\//);
    expect(
      startParamRoute(encodeStartParam({ kind: 'group_challenge', objectId: ID, src: 'group' })),
    ).toBe(`/g/${ID}?src=group`);
  });

  it('ignores garbage and kinds without a screen', () => {
    expect(startParamRoute(undefined)).toBeNull();
    expect(startParamRoute('')).toBeNull();
    expect(startParamRoute('nonsense')).toBeNull();
    expect(startParamRoute('t_short')).toBeNull();
  });

  it('opens cards and the prize page like the bot does', () => {
    expect(
      startParamRoute(encodeStartParam({ kind: 'card', objectId: ID, src: 'instagram' })),
    ).toBe(`/c/${ID}?src=instagram`);
    expect(startParamRoute(encodeStartParam({ kind: 'prize', objectId: ID }))).toBe(
      '/prizes?src=telegram',
    );
  });
});
