import { describe, expect, it } from 'vitest';
import { generateRecoveryCode, normalizeRecoveryCode, pepperedHash, safeEqual } from './crypto';
import { signJwt, verifyJwt } from './jwt';

describe('recovery codes', () => {
  it('are 6 characters from the unambiguous alphabet', () => {
    for (let i = 0; i < 500; i++) {
      expect(generateRecoveryCode()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
    }
  });

  it('normalize user input', () => {
    expect(normalizeRecoveryCode(' ab3-k9 x ')).toBe('AB3K9X');
  });
});

describe('pepperedHash / safeEqual', () => {
  it('depends on the pepper', () => {
    expect(pepperedHash('a', 'x')).not.toBe(pepperedHash('b', 'x'));
    expect(pepperedHash('a', 'x')).toHaveLength(64);
  });

  it('compares strings of different lengths safely', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('jwt', () => {
  const secret = 'x'.repeat(32);
  const claims = { sub: 'u1', sid: 's1', tgv: false, iat: 1000, exp: 2000 };

  it('round-trips valid claims', () => {
    const result = verifyJwt(signJwt(claims, secret), secret, 1500);
    expect(result).toEqual({ ok: true, claims });
  });

  it('rejects expired tokens', () => {
    expect(verifyJwt(signJwt(claims, secret), secret, 2000)).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('rejects a token signed with another secret', () => {
    expect(verifyJwt(signJwt(claims, 'y'.repeat(32)), secret, 1500)).toEqual({
      ok: false,
      reason: 'signature',
    });
  });

  it('rejects alg=none and tampered payloads', () => {
    const token = signJwt(claims, secret);
    const [, payload, sig] = token.split('.');
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(verifyJwt(`${none}.${payload}.`, secret, 1500).ok).toBe(false);
    const tampered = Buffer.from(JSON.stringify({ ...claims, sub: 'admin' })).toString('base64url');
    expect(verifyJwt(`${token.split('.')[0]}.${tampered}.${sig}`, secret, 1500)).toEqual({
      ok: false,
      reason: 'signature',
    });
  });
});
