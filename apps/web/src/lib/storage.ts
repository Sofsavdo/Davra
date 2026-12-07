// localStorage wrapper that never throws (private mode, disabled storage in in-app browsers).

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // storage unavailable: the httpOnly cookies still carry the session
  }
}

export const STORAGE_KEYS = {
  deviceId: 'davra.deviceId',
  guestToken: 'davra.guestToken',
  refreshToken: 'davra.refreshToken',
} as const;

/** Stable per-browser device id required by the auth API (refresh tokens are bound to it). */
export function getDeviceId(): string {
  let id = readStorage(STORAGE_KEYS.deviceId);
  if (!id) {
    id = crypto.randomUUID();
    writeStorage(STORAGE_KEYS.deviceId, id);
  }
  return id;
}
