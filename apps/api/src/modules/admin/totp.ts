import { generateSecret, generateURI, verifySync } from 'otplib';
import { open, seal } from '../../common/secret-box';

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

/** Admin TOTP secrets: AES-256-GCM, key derived from the pepper (purpose `admin-totp-secret`). */
export const encryptSecret = (secret: string, pepper: string): string =>
  seal(secret, pepper, 'admin-totp-secret');

export const decryptSecret = (stored: string, pepper: string): string =>
  open(stored, pepper, 'admin-totp-secret');
