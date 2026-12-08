import { createPublicKey, verify } from 'node:crypto';

export const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

/** Only https pages without credentials; returns the origin used for iframe and message checks. */
export function originOf(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (!url.hostname.includes('.')) return null;
  return url.origin;
}

/** Accepts an Ed25519 public key in PEM (SPKI) form and returns it normalised, or null. */
export function normalizePublicKey(pem: string): string | null {
  try {
    const key = createPublicKey(pem);
    if (key.asymmetricKeyType !== 'ed25519') return null;
    return key.export({ type: 'spki', format: 'pem' }).toString();
  } catch {
    return null;
  }
}

/** What the provider signs: binds the result to this game and session. */
export function signedMessage(code: string, sessionId: string, score: number): Buffer {
  return Buffer.from(`davra:${code}:${sessionId}:${score}`, 'utf8');
}

export function verifyCallback(
  publicKeyPem: string,
  code: string,
  sessionId: string,
  score: number,
  signatureB64: string,
): boolean {
  try {
    return verify(
      null,
      signedMessage(code, sessionId, score),
      createPublicKey(publicKeyPem),
      Buffer.from(signatureB64, 'base64'),
    );
  } catch {
    return false;
  }
}

export interface LicenseWindow {
  active: boolean;
  licenseFrom: Date | null;
  licenseUntil: Date | null;
}

/** A game is playable only while it is switched on and inside its licence window. */
export function playable(g: LicenseWindow, now: Date): boolean {
  if (!g.active) return false;
  if (g.licenseFrom && now < g.licenseFrom) return false;
  if (g.licenseUntil && now >= g.licenseUntil) return false;
  return true;
}

/** The URL the iframe loads: the opaque session id travels as a query parameter. */
export function launchUrl(url: string, sessionId: string): string {
  const u = new URL(url);
  u.searchParams.set('davra_session', sessionId);
  return u.toString();
}
