import { currentTelegramWebApp } from './telegram';
import { getDeviceId, readStorage, STORAGE_KEYS, writeStorage } from './storage';

export interface Me {
  id: string;
  publicId: string;
  displayName: string;
  lang: string;
  regionCode?: string;
  ageGroup?: string;
  heroGender?: 'male' | 'female';
  isTelegramVerified: boolean;
  telegram?: { username?: string };
}

export interface AuthResponse {
  user: Me;
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  guestToken?: string;
  recoveryCode?: string;
}

/** Error with the API's stable error code; the UI translates `code`, never the message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details?: unknown,
  ) {
    super(code);
  }
}

const BASE = '/api/v1';
/** Fired when the API answers USER_BLOCKED; the session provider listens. */
export const BLOCKED_EVENT = 'davra:blocked';

let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

async function send<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  // Lets the server enforce the channel gate on the Mini App only (TZ 5.1).
  if (typeof window !== 'undefined' && currentTelegramWebApp()?.initData) {
    headers['X-Davra-Surface'] = 'miniapp';
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = (json as { error?: { code?: string; details?: unknown } }).error;
    // Staff blocked this account (admin panel → Users): the session shows the blocked screen.
    if (error?.code === 'USER_BLOCKED' && typeof window !== 'undefined') {
      window.dispatchEvent(new Event(BLOCKED_EVENT));
    }
    throw new ApiError(res.status, error?.code ?? 'NETWORK_ERROR', error?.details);
  }
  return json as T;
}

// A returning person is shown from the cached profile before the server confirms the session;
// authenticated calls made meanwhile wait here instead of failing with 401 (released by the session).
let releaseGate: (() => void) | null = null;
let authGate: Promise<void> | null =
  typeof window !== 'undefined' && readStorage('davra.me')
    ? new Promise<void>((resolve) => {
        releaseGate = resolve;
        window.setTimeout(resolve, 8000);
      })
    : null;

export function releaseAuthGate(): void {
  releaseGate?.();
  releaseGate = null;
  authGate = null;
}

/** Calls the API; on an expired access token refreshes once (serialized) and retries. */
export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (authGate) await authGate;
  try {
    return await send<T>(method, path, body);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && (await refreshSession())) {
      return send<T>(method, path, body);
    }
    throw error;
  }
}

/** The current access token, for the Socket.IO handshake of live rooms. */
export function currentAccessToken(): string | null {
  return accessToken;
}

export function applyAuth(result: AuthResponse): Me {
  accessToken = result.accessToken;
  writeStorage(STORAGE_KEYS.refreshToken, result.refreshToken);
  if (result.guestToken) writeStorage(STORAGE_KEYS.guestToken, result.guestToken);
  return result.user;
}

export function clearAuth(): void {
  accessToken = null;
  writeStorage(STORAGE_KEYS.refreshToken, null);
}

/** One refresh at a time: parallel refreshes would look like token reuse and revoke the session. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const result = await send<AuthResponse>(
        'POST',
        '/auth/refresh',
        {
          deviceId: getDeviceId(),
          refreshToken: readStorage(STORAGE_KEYS.refreshToken) ?? undefined,
        },
        false,
      );
      applyAuth(result);
      return true;
    } catch {
      clearAuth();
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export const meApi = {
  update: (body: {
    displayName?: string;
    ageGroup?: string;
    lang?: string;
    regionCode?: string;
    heroGender?: 'male' | 'female';
  }) => api<Me>('PATCH', '/me', body),
  writeAccess: () => api<void>('POST', '/me/telegram/write-access'),
  consent: (kind: 'terms' | 'privacy', granted = true) =>
    api<void>('POST', '/me/consents', { kind, granted }),
};

export const authApi = {
  guest: (body: {
    name?: string;
    acceptTerms?: boolean;
    lang?: string;
    ageGroup?: string;
    ref?: string;
    src?: string;
  }) =>
    send<AuthResponse>(
      'POST',
      '/auth/guest',
      {
        ...body,
        deviceId: getDeviceId(),
        guestToken: readStorage(STORAGE_KEYS.guestToken) ?? undefined,
      },
      false,
    ),
  resumeGuest: () => {
    const guestToken = readStorage(STORAGE_KEYS.guestToken) ?? undefined;
    return send<AuthResponse>(
      'POST',
      '/auth/guest',
      { deviceId: getDeviceId(), guestToken },
      false,
    );
  },
  telegram: (initData: string) =>
    send<AuthResponse>(
      'POST',
      '/auth/telegram',
      {
        initData,
        deviceId: getDeviceId(),
        guestToken: readStorage(STORAGE_KEYS.guestToken) ?? undefined,
      },
      false,
    ),
  recover: (code: string) =>
    send<AuthResponse>('POST', '/auth/recover', { code, deviceId: getDeviceId() }, false),
  startLink: () =>
    api<{ url: string; linkToken: string; expiresAt: string }>('POST', '/auth/telegram-link/start'),
  completeLink: (linkToken: string) =>
    api<AuthResponse>('POST', '/auth/telegram-link', { linkToken, deviceId: getDeviceId() }),
};
