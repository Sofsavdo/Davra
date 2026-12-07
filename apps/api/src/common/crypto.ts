import { generatePublicId } from '@davra/shared';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** URL-safe random token with `bytes` bytes of entropy. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

export function hmacSha256(key: string | Buffer, data: string | Buffer): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** Keyed hash for secrets we must look up later (refresh tokens, guest tokens, recovery codes). */
export function pepperedHash(pepper: string, value: string): string {
  return hmacSha256(pepper, value).toString('hex');
}

/** Constant-time comparison of two strings of possibly different length. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

// Recovery code alphabet without look-alike characters (0/O, 1/I/L).
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A 6-character recovery code (TZ 3.1). ~30^6 ≈ 7.3e8 combinations; brute force is stopped by rate limits. */
export function generateRecoveryCode(length = 6): string {
  const bytes = randomBytes(length * 2);
  let code = '';
  for (let i = 0; code.length < length; i++) {
    // Rejection sampling keeps the distribution uniform.
    const byte = bytes[i % bytes.length]!;
    if (byte < 256 - (256 % RECOVERY_ALPHABET.length)) {
      code += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
    }
    if (i > length * 8) return generateRecoveryCode(length);
  }
  return code;
}

/** Normalizes user input of a recovery code: trims, upper-cases, drops spaces and dashes. */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '');
}

/** 10-character base62 id for share links (users, quizzes, letter boxes...). */
export function newPublicId(): string {
  return generatePublicId((n) => randomBytes(n));
}
