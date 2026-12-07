import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { generateSecret, generateURI, verifySync } from 'otplib';

export const TOTP_ISSUER = 'Davra Admin';

export function newTotpSecret(): string {
  return generateSecret();
}

export function totpUri(email: string, secret: string): string {
  return generateURI({ issuer: TOTP_ISSUER, label: email, secret });
}

/** Accepts the current and the neighbouring 30 s step to tolerate clock drift. */
export function verifyTotp(secret: string, code: string): { valid: boolean; timeStep?: number } {
  if (!/^\d{6}$/.test(code)) return { valid: false };
  try {
    const result = verifySync({ secret, token: code, epochTolerance: 30 });
    return result.valid
      ? { valid: true, timeStep: (result as { timeStep: number }).timeStep }
      : { valid: false };
  } catch {
    return { valid: false };
  }
}

function key(pepper: string): Buffer {
  return Buffer.from(hkdfSync('sha256', pepper, 'davra', 'admin-totp-secret', 32));
}

/** AES-256-GCM with a key derived from the server pepper; the secret never sits in the DB in clear. */
export function encryptSecret(secret: string, pepper: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(pepper), iv);
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function decryptSecret(stored: string, pepper: string): string {
  const [iv, tag, data] = stored.split('.').map((p) => Buffer.from(p, 'base64url'));
  if (!iv || !tag || !data) throw new Error('Malformed encrypted secret');
  const decipher = createDecipheriv('aes-256-gcm', key(pepper), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}
