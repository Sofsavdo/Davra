'use client';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import {
  api,
  ApiError,
  type AuthResponse,
  applyAuth,
  authApi,
  BLOCKED_EVENT,
  type Me,
  releaseAuthGate,
} from '@/lib/api';
import { BlockedScreen } from './blocked-screen';
import { PresencePing } from './presence-ping';
import { clearQueryCache, setQueryScope } from '@/lib/query';
import { readStorage, writeStorage } from '@/lib/storage';
import { loadShareConfig } from '@/lib/share-link';
import { loadTelegramWebApp } from '@/lib/telegram';

const ME_KEY = 'davra.me';
// useLayoutEffect warns on the server; this runs it only in the browser.
const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

type Status = 'loading' | 'anonymous' | 'signed-in';

/**
 * A deploy restarts the API for a few seconds: the first answers are 5xx or no answer at all. That
 * must not look like "no account" (the guest home flashed up for a Telegram user, then swapped to
 * their own). Sign-in retries quietly with these waits, then asks again every few seconds.
 */
const BOOT_RETRY_MS = [600, 1200, 2400, 4000, 6000];
const BOOT_AGAIN_MS = 5000;

function isTransient(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500;
}

async function withBackoff<T>(call: () => Promise<T>, cancelled: () => boolean): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      const wait = BOOT_RETRY_MS[attempt];
      if (!isTransient(error) || wait === undefined || cancelled()) throw error;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

interface SessionValue {
  status: Status;
  me: Me | null;
  isMiniApp: boolean;
  /**
   * False while a returning person is shown from the cached profile and the server has not yet
   * confirmed the session: requests that need auth wait for it.
   */
  authReady: boolean;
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
  const [authReady, setAuthReady] = useState(false);
  // Staff blocked the account: no guest fallback, one plain screen instead of the app.
  const [blocked, setBlocked] = useState(false);
  // Share links are built on click: know the bot's link form before the first share.
  useEffect(() => {
    void loadShareConfig();
  }, []);
  useEffect(() => {
    const onBlocked = () => {
      writeStorage(ME_KEY, null);
      clearQueryCache();
      setMe(null);
      setStatus('anonymous');
      setAuthReady(true);
      releaseAuthGate();
      setBlocked(true);
    };
    window.addEventListener(BLOCKED_EVENT, onBlocked);
    return () => window.removeEventListener(BLOCKED_EVENT, onBlocked);
  }, []);

  const accept = useCallback((result: AuthResponse) => {
    const user = applyAuth(result);
    setQueryScope(user.id);
    writeStorage(ME_KEY, JSON.stringify(user));
    setMe(user);
    setStatus('signed-in');
    setAuthReady(true);
    releaseAuthGate();
  }, []);

  // A returning person sees their screen at once from the cached profile (before the first paint
  // after hydration), while the server confirms the session in the background.
  useBrowserLayoutEffect(() => {
    const raw = readStorage(ME_KEY);
    if (!raw) return;
    try {
      const cached = JSON.parse(raw) as Me;
      if (!cached?.id) return;
      setQueryScope(cached.id);
      setMe(cached);
      setStatus('signed-in');
    } catch {
      writeStorage(ME_KEY, null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    /** One pass: Telegram sign-in, else the guest token, else anonymous. Returns false to ask again. */
    const boot = async (): Promise<boolean> => {
      const webApp = await loadTelegramWebApp();
      if (cancelled) return true;
      if (webApp?.initData) {
        setIsMiniApp(true);
        try {
          accept(
            await withBackoff(
              () => authApi.telegram(webApp.initData),
              () => cancelled,
            ),
          );
          return true;
        } catch (error) {
          // a blocked Telegram account must not continue as a fresh guest
          if (error instanceof ApiError && error.code === 'USER_BLOCKED') return true;
          // A server that is down (a deploy) is not a reason to turn a Telegram user into a guest.
          if (isTransient(error)) return false;
          // otherwise fall back to the guest flow below
        }
      }
      try {
        accept(
          await withBackoff(
            () => authApi.resumeGuest(),
            () => cancelled,
          ),
        );
        return true;
      } catch (error) {
        if (cancelled) return true;
        // Same for a returning person: keep their cached screen and the skeleton, try again soon.
        if (isTransient(error)) return false;
        if (readStorage(ME_KEY)) {
          writeStorage(ME_KEY, null);
          clearQueryCache();
        }
        setMe(null);
        setStatus('anonymous');
        setAuthReady(true);
        releaseAuthGate();
        return true;
      }
    };

    const run = () => {
      void boot().then((done) => {
        if (!done && !cancelled) timer = window.setTimeout(run, BOOT_AGAIN_MS);
      });
    };
    run();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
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

  const value = useMemo(
    () => ({ status, me, isMiniApp, authReady, accept }),
    [status, me, isMiniApp, authReady, accept],
  );
  return (
    <SessionContext.Provider value={value}>
      {blocked ? <BlockedScreen /> : children}
      <PresencePing active={status === 'signed-in' && !blocked} miniApp={isMiniApp} />
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
