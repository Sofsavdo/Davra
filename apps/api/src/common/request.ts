import type { Request } from 'express';

/** Authenticated principal attached to the request by AuthGuard. */
export interface AuthUser {
  id: string;
  sessionId: string;
  isTelegramVerified: boolean;
}

export interface AppRequest extends Request {
  user?: AuthUser;
}

/** Client IP as seen through the configured number of trusted proxies (`trust proxy`). */
export function clientIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

export function userAgent(req: Request): string | undefined {
  const ua = req.headers['user-agent'];
  return typeof ua === 'string' ? ua.slice(0, 512) : undefined;
}

/** Reads one cookie from the raw header without extra dependencies. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
