'use client';

import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api';

const KNOWN = new Set([
  'NAME_REJECTED',
  'NAME_REQUIRED',
  'RATE_LIMITED',
  'RECOVERY_INVALID',
  'USE_TELEGRAM',
  'LINK_INVALID',
  'ALREADY_LINKED',
]);

/** Translates an API error code; unknown codes get the generic message. */
export function ErrorText({ error }: { error: unknown }) {
  const t = useTranslations('errors');
  if (!error) return null;
  const code = error instanceof ApiError && KNOWN.has(error.code) ? error.code : 'generic';
  return (
    <p role="alert" className="error">
      {t(code)}
    </p>
  );
}
