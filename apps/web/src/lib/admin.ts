import { ApiError } from './api';

export interface AdminMe {
  id: string;
  email: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  mustChangePassword: boolean;
  /** False when the server runs without admin 2FA: the code box is hidden. */
  twoFactor?: boolean;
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

/** Requests in flight, for the panel's top progress bar. */
let inFlight = 0;
const busyEvent = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('davra-admin-busy', { detail: inFlight }));
  }
};

async function call<T>(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  totp?: string,
): Promise<T> {
  inFlight += 1;
  busyEvent();
  try {
    return await request<T>(base, method, path, body, totp);
  } finally {
    inFlight -= 1;
    busyEvent();
  }
}

async function request<T>(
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
  { id: 'dashboard', permission: 'dashboard.read', group: 'overview' },
  { id: 'live', permission: 'dashboard.read', group: 'overview' },
  { id: 'alerts', permission: 'dashboard.read', group: 'overview' },
  { id: 'health', permission: 'dashboard.read', group: 'overview' },
  { id: 'growth', permission: 'analytics.read', group: 'growth' },
  { id: 'analytics', permission: 'analytics.read', group: 'growth' },
  { id: 'reports', permission: 'analytics.read', group: 'growth' },
  { id: 'users', permission: 'users.read', group: 'people' },
  { id: 'moderation', permission: 'moderation.read', group: 'people' },
  { id: 'content', permission: 'content.read', group: 'content' },
  { id: 'broadcasts', permission: 'broadcast.read', group: 'content' },
  { id: 'prizes', permission: 'prizes.read', group: 'prizes' },
  { id: 'promo', permission: 'prizes.read', group: 'prizes' },
  { id: 'sponsors', permission: 'sponsors.read', group: 'prizes' },
  { id: 'tasks', permission: 'campaigns.read', group: 'prizes' },
  { id: 'reviews', permission: 'prizes.review', group: 'prizes' },
  { id: 'recommend', permission: 'recommendations.read', group: 'prizes' },
  { id: 'finance', permission: 'finance.read', group: 'prizes' },
  { id: 'settings', permission: 'settings.read', group: 'system' },
  { id: 'staff', permission: 'admins.read', group: 'system' },
  { id: 'audit', permission: 'audit.read', group: 'system' },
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

const pad2 = (n: number) => String(n).padStart(2, '0');

/** One date format across the panel: 10.12.2026. */
export function fmtDate(iso: string | Date): string {
  const d = new Date(iso);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/** One date-time format across the panel: 10.12.2026 09:32. */
export function fmtDateTime(iso: string | Date): string {
  const d = new Date(iso);
  return `${fmtDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
