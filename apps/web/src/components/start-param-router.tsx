'use client';

import { decodeStartParam } from '@davra/shared';
import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { currentTelegramWebApp } from '@/lib/telegram';
import { useSession } from './session-provider';

/** Opens the shared object from a Mini App `startapp` link (TZ 3.2), keeping ref/src. */
export function StartParamRouter() {
  const { status, isMiniApp } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current || !isMiniApp || status === 'loading' || pathname !== '/') return;
    handled.current = true;
    const payload = decodeStartParam(currentTelegramWebApp()?.initDataUnsafe.start_param);
    if (payload?.kind !== 'quiz' && payload?.kind !== 'letter_box') return;
    const query = new URLSearchParams();
    if (payload.refUserId) query.set('ref', payload.refUserId);
    query.set('src', payload.src ?? 'telegram');
    const base = payload.kind === 'letter_box' ? '/l' : '/q';
    router.replace(`${base}/${payload.objectId}?${query.toString()}`);
  }, [status, isMiniApp, pathname, router]);

  return null;
}
