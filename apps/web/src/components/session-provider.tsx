'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { api, type AuthResponse, applyAuth, authApi, type Me } from '@/lib/api';
import { loadTelegramWebApp } from '@/lib/telegram';

type Status = 'loading' | 'anonymous' | 'signed-in';

interface SessionValue {
  status: Status;
  me: Me | null;
  isMiniApp: boolean;
  /** Stores a successful auth response (sign-in, link, recovery). */
  accept(result: AuthResponse): void;
}

const SessionContext = createContext<SessionValue | null>(null);

/**
 * Restores the session on load: inside Telegram via initData (verified by the server),
 * on the web from the guest token cookie/localStorage. Never shows a login wall: a visitor
 * without a profile stays anonymous until they type a name (TZ 2.2, 3.1).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [isMiniApp, setIsMiniApp] = useState(false);

  const accept = useCallback((result: AuthResponse) => {
    setMe(applyAuth(result));
    setStatus('signed-in');
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const webApp = await loadTelegramWebApp();
      if (cancelled) return;
      if (webApp?.initData) {
        setIsMiniApp(true);
        try {
          accept(await authApi.telegram(webApp.initData));
          return;
        } catch {
          // fall back to the guest flow below
        }
      }
      try {
        accept(await authApi.resumeGuest());
      } catch {
        if (!cancelled) setStatus('anonymous');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accept]);

  // The layout keeps page content hidden behind a skeleton until the session is known, so a screen
  // never first renders as "anonymous" and then jumps to the signed-in version.
  useEffect(() => {
    document.documentElement.dataset.session = status;
  }, [status]);

  // One app_open per person per Tashkent-agnostic local day: the base of DAU, retention and K-factor.
  useEffect(() => {
    if (status !== 'signed-in') return;
    try {
      const today = new Date().toDateString();
      if (localStorage.getItem('davra.appOpen') === today) return;
      localStorage.setItem('davra.appOpen', today);
    } catch {
      return;
    }
    void api('POST', '/analytics/events', {
      name: 'app_open',
      platform: isMiniApp ? 'miniapp' : 'web',
    }).catch(() => undefined);
  }, [status, isMiniApp]);

  const value = useMemo(() => ({ status, me, isMiniApp, accept }), [status, me, isMiniApp, accept]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
