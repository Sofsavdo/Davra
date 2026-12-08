import { hmacSha256, safeEqual } from '../../common/crypto';

/**
 * A game session token binds a session to its user and expiry with an HMAC (TZ 4.8). The client sends it
 * back with the result; a forged or edited token fails verification. Nothing secret is inside it.
 */
export function signSessionToken(
  pepper: string,
  sessionId: string,
  userId: string,
  expiresAt: Date,
): string {
  const payload = `${sessionId}.${userId}.${expiresAt.getTime()}`;
  return `${Buffer.from(payload).toString('base64url')}.${mac(pepper, payload)}`;
}

export interface VerifiedToken {
  sessionId: string;
  userId: string;
  expiresAt: Date;
}

export function verifySessionToken(pepper: string, token: string): VerifiedToken | null {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const payload = Buffer.from(body, 'base64url').toString('utf8');
  if (!safeEqual(mac(pepper, payload), sig)) return null;
  const [sessionId, userId, exp] = payload.split('.');
  const ms = Number(exp);
  if (!sessionId || !userId || !Number.isFinite(ms)) return null;
  return { sessionId, userId, expiresAt: new Date(ms) };
}

function mac(pepper: string, payload: string): string {
  return hmacSha256(pepper, `game-session:${payload}`).toString('base64url');
}
