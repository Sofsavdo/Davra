'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from '@/i18n/navigation';
import { currentTelegramWebApp, isTelegramMiniApp, loadTelegramWebApp } from '@/lib/telegram';

/**
 * Inside Telegram the header's own back arrow works like the app's back button: during a round it
 * leaves the round (same as the X), elsewhere it goes back, or home when there is no history.
 */
export function TelegramBackButton() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isTelegramMiniApp()) return;
    let back: (() => void) | null = null;
    let alive = true;
    void loadTelegramWebApp().then((webApp) => {
      const button = webApp?.BackButton;
      if (!alive || !button) return;
      if (pathname === '/') {
        button.hide();
        return;
      }
      back = () => {
        const exit = document.querySelector<HTMLAnchorElement>('.play-exit');
        if (exit) exit.click();
        else if (window.history.length > 1) router.back();
        else router.push('/');
      };
      button.onClick(back);
      button.show();
    });
    return () => {
      alive = false;
      if (back) currentTelegramWebApp()?.BackButton?.offClick(back);
    };
  }, [pathname, router]);

  return null;
}
