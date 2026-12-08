'use client';

import { useEffect } from 'react';
import { usePathname } from '@/i18n/navigation';

/** Every new screen opens at its top (the browser may keep the previous scroll position). */
export function ScrollToTop() {
  const pathname = usePathname();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
