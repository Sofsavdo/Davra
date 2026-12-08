import { ApiError } from './api';

export interface AdminMe {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  mustChangePassword: boolean;
}

export interface LoginStep {
  step: 'totp' | 'enroll';
  challenge: string;
  enroll?: { secret: string; otpauthUrl: string };
}

const BASE = '/api/v1/admin';

/**
 * Calls the admin API with the httpOnly session cookie. Every call carries the CSRF header
 * (the API rejects mutations without it); `totp` is the fresh 2FA code for critical actions.
 */
export async function adminApi<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  totp?: string,
): Promise<T> {
  const headers: Record<string, string> = { 'X-Davra-Admin': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (totp) headers['X-Admin-Totp'] = totp;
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
    throw new ApiError(res.status, error?.code ?? 'NETWORK_ERROR', error?.details);
  }
  return json as T;
}

export const can = (me: AdminMe, permission: string): boolean =>
  me.permissions.includes(permission);

/** Sections of the panel and the permission that opens each one (TZ 8.1). */
export const SECTIONS = [
  { id: 'dashboard', permission: 'dashboard.read' },
  { id: 'users', permission: 'users.read' },
  { id: 'moderation', permission: 'moderation.read' },
  { id: 'content', permission: 'content.read' },
  { id: 'broadcasts', permission: 'broadcast.read' },
  { id: 'settings', permission: 'settings.read' },
  { id: 'staff', permission: 'admins.read' },
  { id: 'audit', permission: 'audit.read' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];
