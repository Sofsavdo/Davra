'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/api';
import { placeOf } from '@/lib/presence';

const BEAT_MS = 30_000;

/**
 * Tells the server every 30 s, while the tab is visible, which screen the person is on.
 * Feeds the admin live view only; a failure is ignored.
 */
export function PresencePing({ active, miniApp }: { active: boolean; miniApp: boolean }) {
  const pathname = usePathname();
  const place = placeOf(pathname ?? '/');
  const last = useRef(0);

  useEffect(() => {
    if (!active || !place) return;
    const beat = (force = false) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (!force && now - last.current < BEAT_MS - 1000) return;
      last.current = now;
      void api('POST', '/presence', { place, platform: miniApp ? 'miniapp' : 'web' }).catch(
        () => undefined,
      );
    };
    beat(true);
    const timer = window.setInterval(() => beat(), BEAT_MS);
    const onVisible = () => beat();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active, place, miniApp]);

  return null;
}
