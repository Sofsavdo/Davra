import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  launchUrl,
  normalizePublicKey,
  originOf,
  playable,
  signedMessage,
  verifyCallback,
} from './external-game-rules';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const signature = (code: string, id: string, score: number) =>
  sign(null, signedMessage(code, id, score), privateKey).toString('base64');

describe('external game rules (TZ 4.8)', () => {
  it('accepts only https pages without credentials', () => {
    expect(originOf('https://games.example.com/play?x=1')).toBe('https://games.example.com');
    expect(originOf('http://games.example.com')).toBeNull();
    expect(originOf('https://user:pw@games.example.com')).toBeNull();
    expect(originOf('https://localhost')).toBeNull();
    expect(originOf('javascript:alert(1)')).toBeNull();
  });
  it('verifies the provider signature and nothing else', () => {
    const sig = signature('ball', 'sess-1', 420);
    expect(verifyCallback(pem, 'ball', 'sess-1', 420, sig)).toBe(true);
    expect(verifyCallback(pem, 'ball', 'sess-1', 421, sig)).toBe(false);
    expect(verifyCallback(pem, 'ball', 'sess-2', 420, sig)).toBe(false);
    expect(verifyCallback(pem, 'other', 'sess-1', 420, sig)).toBe(false);
    expect(verifyCallback(pem, 'ball', 'sess-1', 420, 'not-base64!')).toBe(false);
  });
  it('rejects keys that are not Ed25519', () => {
    expect(normalizePublicKey(pem)).toContain('BEGIN PUBLIC KEY');
    expect(normalizePublicKey('garbage')).toBeNull();
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
    expect(normalizePublicKey(rsa.export({ type: 'spki', format: 'pem' }).toString())).toBeNull();
  });
  it('is playable only inside the licence window', () => {
    const now = new Date('2026-12-08T00:00:00Z');
    const base = { active: true, licenseFrom: null, licenseUntil: null };
    expect(playable(base, now)).toBe(true);
    expect(playable({ ...base, active: false }, now)).toBe(false);
    expect(playable({ ...base, licenseUntil: new Date('2026-12-08T00:00:00Z') }, now)).toBe(false);
    expect(playable({ ...base, licenseFrom: new Date('2026-12-09T00:00:00Z') }, now)).toBe(false);
  });
  it('adds the session to the launch url', () => {
    expect(launchUrl('https://g.example.com/p?a=1', 'abc')).toBe(
      'https://g.example.com/p?a=1&davra_session=abc',
    );
  });
});
