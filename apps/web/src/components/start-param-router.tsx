'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { startParamRoute } from '@/lib/start-route';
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
    const target = startParamRoute(currentTelegramWebApp()?.initDataUnsafe.start_param);
    if (target) router.replace(target);
  }, [status, isMiniApp, pathname, router]);

  return null;
}
