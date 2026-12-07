'use client';

import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'ADMIN_AUTH_REQUIRED',
  'ADMIN_CHALLENGE_EXPIRED',
  'ADMIN_FORBIDDEN',
  'ADMIN_INVALID_CREDENTIALS',
  'ADMIN_LOCKED',
  'ADMIN_TOTP_INVALID',
  'PASSWORD_WEAK',
  'REAUTH_REQUIRED',
  'REAUTH_INVALID',
  'RATE_LIMITED',
  'GAME_DISABLED',
]);

/** Staff-facing error line: a translated message for known codes, else the code itself. */
export function AdminError({ error }: { error: unknown }) {
  const t = useTranslations('admin.errors');
  if (!error) return null;
  const code = error instanceof ApiError ? error.code : 'NETWORK_ERROR';
  const text = KNOWN.has(code) ? t(code) : t('generic', { code });
  return (
    <p role="alert" className="error">
      {text}
    </p>
  );
}
