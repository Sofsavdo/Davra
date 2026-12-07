import { generateSync } from 'otplib';
import { describe, expect, it } from 'vitest';
import { hashPassword, passwordProblem, verifyPassword } from './password';
import { decryptSecret, encryptSecret, newTotpSecret, verifyTotp } from './totp';

describe('admin passwords', () => {
  it('hashes and verifies', async () => {
    const hash = await hashPassword('Correct-Horse-9');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('Correct-Horse-9', hash)).toBe(true);
    expect(await verifyPassword('wrong-Horse-9', hash)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });

  it('enforces a policy', () => {
    expect(passwordProblem('short1A!')).toBe('too_short');
    expect(passwordProblem('alllowercaseletters')).toBe('too_simple');
    expect(passwordProblem('Long-enough-pass9')).toBeNull();
  });
});

describe('admin TOTP', () => {
  it('round-trips the encrypted secret and verifies codes', () => {
    const secret = newTotpSecret();
    const stored = encryptSecret(secret, 'pepper-pepper-pepper-pepper-1234');
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored, 'pepper-pepper-pepper-pepper-1234')).toBe(secret);
    expect(() => decryptSecret(stored, 'another-pepper-another-pepper-12')).toThrow();
    expect(verifyTotp(secret, generateSync({ secret })).valid).toBe(true);
    expect(verifyTotp(secret, '000000').valid).toBe(false);
    expect(verifyTotp(secret, 'abc').valid).toBe(false);
  });
});
