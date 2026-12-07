import { createHash } from 'node:crypto';
import { hmacSha256, safeEqual } from '../../common/crypto';

/** Telegram user fields we keep. Everything comes from data whose signature we verified. */
export interface TelegramUserData {
  id: number;
  firstName?: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
  isPremium?: boolean;
  photoUrl?: string;
  /** The bot may write to this user (initData `allows_write_to_pm`, or the user pressed Start). */
  allowsWriteToPm?: boolean;
}

export interface VerifiedInitData {
  user: TelegramUserData;
  authDate: number;
  startParam?: string;
  chatType?: string;
  chatInstance?: string;
}

export type TelegramVerifyError = 'malformed' | 'signature' | 'expired' | 'no_user';
export type TelegramVerifyResult<T> =
  { ok: true; data: T } | { ok: false; reason: TelegramVerifyError };

function checkString(entries: [string, string][]): string {
  return entries
    .filter(([key]) => key !== 'hash')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

function checkAge(authDate: number, maxAgeSec: number, nowSec: number): boolean {
  // Allow a little clock skew into the future, never more.
  return authDate <= nowSec + 60 && nowSec - authDate <= maxAgeSec;
}

/**
 * Verifies Mini App `initData` (TZ 3.2): HMAC-SHA256 with key HMAC_SHA256("WebAppData", botToken)
 * over the sorted `key=value` lines except `hash`; rejects `auth_date` older than `maxAgeSec`.
 */
export function verifyInitData(
  raw: string,
  botToken: string,
  maxAgeSec: number,
  nowSec = Math.floor(Date.now() / 1000),
): TelegramVerifyResult<VerifiedInitData> {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(raw);
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  const hash = params.get('hash');
  const authDate = Number(params.get('auth_date'));
  if (!hash || !/^[0-9a-f]{64}$/.test(hash) || !Number.isInteger(authDate)) {
    return { ok: false, reason: 'malformed' };
  }

  const secret = hmacSha256('WebAppData', botToken);
  const expected = hmacSha256(secret, checkString([...params.entries()])).toString('hex');
  if (!safeEqual(hash, expected)) return { ok: false, reason: 'signature' };
  if (!checkAge(authDate, maxAgeSec, nowSec)) return { ok: false, reason: 'expired' };

  const userRaw = params.get('user');
  if (!userRaw) return { ok: false, reason: 'no_user' };
  let user: Record<string, unknown>;
  try {
    user = JSON.parse(userRaw) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (typeof user.id !== 'number' || !Number.isSafeInteger(user.id))
    return { ok: false, reason: 'malformed' };

  return {
    ok: true,
    data: {
      user: {
        id: user.id,
        firstName: typeof user.first_name === 'string' ? user.first_name : undefined,
        lastName: typeof user.last_name === 'string' ? user.last_name : undefined,
        username: typeof user.username === 'string' ? user.username : undefined,
        languageCode: typeof user.language_code === 'string' ? user.language_code : undefined,
        isPremium: user.is_premium === true,
        photoUrl: typeof user.photo_url === 'string' ? user.photo_url : undefined,
        allowsWriteToPm: user.allows_write_to_pm === true,
      },
      authDate,
      startParam: params.get('start_param') ?? undefined,
      chatType: params.get('chat_type') ?? undefined,
      chatInstance: params.get('chat_instance') ?? undefined,
    },
  };
}

/** Fields sent by the Telegram Login Widget (web). */
export interface LoginWidgetData {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

/**
 * Verifies Telegram Login Widget data: HMAC-SHA256 with key SHA256(botToken)
 * over the sorted `key=value` lines except `hash`.
 */
export function verifyLoginWidget(
  data: LoginWidgetData,
  botToken: string,
  maxAgeSec: number,
  nowSec = Math.floor(Date.now() / 1000),
): TelegramVerifyResult<TelegramUserData> {
  if (!data || typeof data.hash !== 'string' || !/^[0-9a-f]{64}$/.test(data.hash)) {
    return { ok: false, reason: 'malformed' };
  }
  const entries = Object.entries(data)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => [k, String(v)] as [string, string]);
  const secret = createHash('sha256').update(botToken).digest();
  const expected = hmacSha256(secret, checkString(entries)).toString('hex');
  if (!safeEqual(data.hash, expected)) return { ok: false, reason: 'signature' };
  if (!checkAge(Number(data.auth_date), maxAgeSec, nowSec)) return { ok: false, reason: 'expired' };
  if (!Number.isSafeInteger(data.id)) return { ok: false, reason: 'malformed' };
  return {
    ok: true,
    data: {
      id: data.id,
      firstName: data.first_name,
      lastName: data.last_name,
      username: data.username,
      photoUrl: data.photo_url,
    },
  };
}
