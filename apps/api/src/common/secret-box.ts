import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * AES-256-GCM with a key derived from the server pepper AND a purpose label, so a leak or misuse in one
 * place (e.g. voucher codes) does not open another (e.g. admin TOTP secrets).
 */
export type SecretPurpose = 'admin-totp-secret' | 'voucher-code' | 'prize-webhook-secret';

function key(pepper: string, purpose: SecretPurpose): Buffer {
  return Buffer.from(hkdfSync('sha256', pepper, 'davra', purpose, 32));
}

export function seal(secret: string, pepper: string, purpose: SecretPurpose): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(pepper, purpose), iv);
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

function openOnce(stored: string, pepper: string, purpose: SecretPurpose): string {
  const [iv, tag, data] = stored.split('.').map((p) => Buffer.from(p, 'base64url'));
  if (!iv || !tag || !data) throw new Error('Malformed encrypted secret');
  const decipher = createDecipheriv('aes-256-gcm', key(pepper, purpose), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Opens a value sealed for `purpose`. Values written before purposes existed used the TOTP label, so
 * those are still readable (`legacy`); new writes always use the real purpose.
 */
export function open(
  stored: string,
  pepper: string,
  purpose: SecretPurpose,
  legacy?: SecretPurpose,
): string {
  try {
    return openOnce(stored, pepper, purpose);
  } catch (error) {
    if (!legacy) throw error;
    return openOnce(stored, pepper, legacy);
  }
}
