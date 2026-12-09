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
const CABINET_BASE = '/api/v1/cabinet';

/**
 * Calls the admin API with the httpOnly session cookie. Every call carries the CSRF header
 * (the API rejects mutations without it); `totp` is the fresh 2FA code for critical actions.
 */
export function adminApi<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  totp?: string,
): Promise<T> {
  return call<T>(BASE, method, path, body, totp);
}

/** The sponsor cabinet API: the same session cookie, scoped to the signed-in sponsor. */
export function cabinetApi<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  totp?: string,
): Promise<T> {
  return call<T>(CABINET_BASE, method, path, body, totp);
}

async function call<T>(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  totp?: string,
): Promise<T> {
  const headers: Record<string, string> = { 'X-Davra-Admin': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (totp) headers['X-Admin-Totp'] = totp;
  const res = await fetch(`${base}${path}`, {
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
  { id: 'live', permission: 'dashboard.read' },
  { id: 'alerts', permission: 'dashboard.read' },
  { id: 'health', permission: 'dashboard.read' },
  { id: 'growth', permission: 'analytics.read' },
  { id: 'analytics', permission: 'analytics.read' },
  { id: 'reports', permission: 'analytics.read' },
  { id: 'users', permission: 'users.read' },
  { id: 'moderation', permission: 'moderation.read' },
  { id: 'content', permission: 'content.read' },
  { id: 'broadcasts', permission: 'broadcast.read' },
  { id: 'prizes', permission: 'prizes.read' },
  { id: 'promo', permission: 'prizes.read' },
  { id: 'sponsors', permission: 'sponsors.read' },
  { id: 'reviews', permission: 'prizes.review' },
  { id: 'recommend', permission: 'recommendations.read' },
  { id: 'finance', permission: 'finance.read' },
  { id: 'settings', permission: 'settings.read' },
  { id: 'staff', permission: 'admins.read' },
  { id: 'audit', permission: 'audit.read' },
] as const;

/** Sections of the sponsor cabinet (TZ 8.3). */
export const SPONSOR_SECTIONS = [
  { id: 'overview', permission: 'cabinet.read' },
  { id: 'orders', permission: 'cabinet.read' },
  { id: 'invoices', permission: 'cabinet.read' },
  { id: 'myPrizes', permission: 'cabinet.read' },
  { id: 'newOrder', permission: 'cabinet.orders' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'] | (typeof SPONSOR_SECTIONS)[number]['id'];

/** Uploads one file as the raw request body (images and PDFs; the server checks the real type). */
export async function uploadFile<T>(path: string, file: File): Promise<T> {
  const res = await fetch(
    `${path}${path.includes('?') ? '&' : '?'}filename=${encodeURIComponent(file.name)}`,
    {
      method: 'POST',
      headers: {
        'X-Davra-Admin': '1',
        'Content-Type':
          file.type === 'application/pdf' || file.type.startsWith('image/')
            ? file.type
            : 'application/octet-stream',
      },
      credentials: 'same-origin',
      body: file,
    },
  );
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = (json as { error?: { code?: string; details?: unknown } }).error;
    throw new ApiError(res.status, error?.code ?? 'NETWORK_ERROR', error?.details);
  }
  return json as T;
}
